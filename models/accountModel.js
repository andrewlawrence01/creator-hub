import pool from '../database/db.js';

// Retrieve workspaces and eligible teammates for account deletion.
async function getDeletionOptions(userId) {
    const memberships = await pool.query(
        `SELECT
            w.workspace_id,
            w.workspace_name,
            w.workspace_type,
            w.organization_id,
            o.organization_name,
            wm.workspace_role
         FROM workspace_members wm
         JOIN workspaces w ON wm.workspace_id = w.workspace_id
         LEFT JOIN organizations o
            ON w.organization_id = o.organization_id
         WHERE wm.user_id = $1
         ORDER BY w.workspace_type, w.workspace_name`,
        [userId]
    );

    const personalWorkspaces = memberships.rows.filter(
        workspace => workspace.workspace_type === 'personal'
    );

    const sharedWorkspaces = [];

    for (const workspace of memberships.rows) {
        if (workspace.workspace_type !== 'organization') continue;

        const members = await pool.query(
            `SELECT
                u.user_id,
                u.first_name,
                u.last_name,
                wm.workspace_role
             FROM workspace_members wm
             JOIN users u ON wm.user_id = u.user_id
             WHERE wm.workspace_id = $1
               AND wm.user_id <> $2
             ORDER BY
                CASE
                    WHEN wm.workspace_role = 'owner' THEN 1
                    WHEN wm.workspace_role = 'admin' THEN 2
                    ELSE 3
                END,
                u.first_name,
                u.last_name`,
            [workspace.workspace_id, userId]
        );

        sharedWorkspaces.push({
            ...workspace,
            eligibleMembers: members.rows
        });
    }

    return { personalWorkspaces, sharedWorkspaces };
}

// Permanently delete an account while preserving shared work.
async function deleteAccount({
    userId,
    replacementsByWorkspace = {}
}) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Serialize account deletions to protect the last-admin check.
        await client.query(
            'SELECT pg_advisory_xact_lock($1)',
            [741852963]
        );

        // Verify the account exists and lock its record.
        const accountResult = await client.query(
            `SELECT user_id, global_role
             FROM users
             WHERE user_id = $1
             FOR UPDATE`,
            [userId]
        );

        if (accountResult.rowCount === 0) {
            throw new Error('The account could not be found.');
        }

        const account = accountResult.rows[0];

        // Prevent deletion of the last administrator.
        if (account.global_role === 'admin') {
            const adminCount = await client.query(
                `SELECT COUNT(*) AS total
                 FROM users
                 WHERE global_role = 'admin'`
            );

            if (Number(adminCount.rows[0].total) <= 1) {
                throw new Error(
                    'The last administrator account cannot be deleted.'
                );
            }
        }

        // Lock the departing user's memberships and workspaces.
        const memberships = await client.query(
            `SELECT
                w.workspace_id,
                w.workspace_name,
                w.workspace_type,
                w.organization_id,
                wm.workspace_role
             FROM workspace_members wm
             JOIN workspaces w ON wm.workspace_id = w.workspace_id
             WHERE wm.user_id = $1
             FOR UPDATE OF wm, w`,
            [userId]
        );

        const personalWorkspaces = memberships.rows.filter(
            workspace => workspace.workspace_type === 'personal'
        );

        const sharedWorkspaces = memberships.rows.filter(
            workspace => workspace.workspace_type === 'organization'
        );

        // Include organizations the user created, even if they are
        // no longer a member of one of their workspaces.
        const sharedOrganizationIds = [
            ...new Set(
                sharedWorkspaces
                    .map(workspace => workspace.organization_id)
                    .filter(id => id !== null)
                    .map(Number)
            )
        ];

        const organizations = await client.query(
            `SELECT
                organization_id,
                organization_name,
                created_by
             FROM organizations
             WHERE created_by = $1
                OR organization_id = ANY($2::integer[])
             FOR UPDATE`,
            [userId, sharedOrganizationIds]
        );

        const affectedOrganizationIds = organizations.rows.map(
            organization => Number(organization.organization_id)
        );

        // Lock every workspace and membership in affected organizations.
        if (affectedOrganizationIds.length > 0) {
            await client.query(
                `SELECT workspace_id
                 FROM workspaces
                 WHERE organization_id = ANY($1::integer[])
                 FOR UPDATE`,
                [affectedOrganizationIds]
            );

            await client.query(
                `SELECT wm.membership_id
                 FROM workspace_members wm
                 JOIN workspaces w
                    ON wm.workspace_id = w.workspace_id
                 WHERE w.organization_id = ANY($1::integer[])
                 FOR UPDATE OF wm`,
                [affectedOrganizationIds]
            );
        }

        // Lock all memberships in the user's personal workspaces too.
        const personalWorkspaceIds = personalWorkspaces.map(
            workspace => Number(workspace.workspace_id)
        );

        if (personalWorkspaceIds.length > 0) {
            await client.query(
                `SELECT membership_id
                 FROM workspace_members
                 WHERE workspace_id = ANY($1::integer[])
                 FOR UPDATE`,
                [personalWorkspaceIds]
            );
        }

        const organizationsToDelete = new Set();
        const organizationOwners = new Map();

        // Determine which organizations have no remaining members.
        for (const organization of organizations.rows) {
            const organizationId = Number(organization.organization_id);

            const remainingMembers = await client.query(
                `SELECT DISTINCT wm.user_id
                 FROM workspace_members wm
                 JOIN workspaces w
                    ON wm.workspace_id = w.workspace_id
                 WHERE w.organization_id = $1
                   AND wm.user_id <> $2`,
                [organizationId, userId]
            );

            if (remainingMembers.rowCount === 0) {
                organizationsToDelete.add(organizationId);
                continue;
            }

            // Transfer creator ownership if the departing user
            // originally created this organization.
            if (Number(organization.created_by) === Number(userId)) {
                const ownerWorkspaces = sharedWorkspaces.filter(
                    workspace =>
                        Number(workspace.organization_id) === organizationId &&
                        workspace.workspace_role === 'owner'
                );

                if (ownerWorkspaces.length === 0) {
                    throw new Error(
                        `Ownership of "${organization.organization_name}" ` +
                        'must be transferred before account deletion.'
                    );
                }

                // Use the first owner workspace's selection as the
                // organization-level ownership replacement.
                const ownershipWorkspace = ownerWorkspaces[0];

                const replacementId = Number(
                    replacementsByWorkspace[ownershipWorkspace.workspace_id]
                );

                const validReplacement = remainingMembers.rows.some(
                    member =>
                        Number(member.user_id) === replacementId
                );

                if (!Number.isSafeInteger(replacementId) ||
                    !validReplacement) {
                    throw new Error(
                        `Select an existing member as the new owner of ` +
                        `"${organization.organization_name}".`
                    );
                }

                // Every workspace owned by the departing creator must
                // transfer ownership to this same selected teammate.
                for (const workspace of ownerWorkspaces) {
                    const workspaceReplacement = Number(
                        replacementsByWorkspace[workspace.workspace_id]
                    );

                    if (workspaceReplacement !== replacementId) {
                        throw new Error(
                            `Select the same new owner for every workspace ` +
                            `owned by you in "${organization.organization_name}".`
                        );
                    }
                }

                organizationOwners.set(
                    organizationId,
                    replacementId
                );
            }
        }

        // Validate every surviving shared workspace.
        const replacements = new Map();

        for (const workspace of sharedWorkspaces) {
            const organizationId = Number(workspace.organization_id);

            if (organizationsToDelete.has(organizationId)) {
                continue;
            }

            const remainingMembers = await client.query(
                `SELECT user_id
                 FROM workspace_members
                 WHERE workspace_id = $1
                   AND user_id <> $2`,
                [workspace.workspace_id, userId]
            );

            if (remainingMembers.rowCount === 0) {
                throw new Error(
                    `Workspace "${workspace.workspace_name}" has no other ` +
                    'members. Add or assign another member before deleting ' +
                    'this account so its shared work can be preserved.'
                );
            }

            const replacementId = Number(
                replacementsByWorkspace[workspace.workspace_id]
            );

            const validReplacement = remainingMembers.rows.some(
                member =>
                    Number(member.user_id) === replacementId
            );

            if (!Number.isSafeInteger(replacementId) ||
                !validReplacement) {
                throw new Error(
                    `Select an existing teammate for ` +
                    `"${workspace.workspace_name}".`
                );
            }

            replacements.set(
                Number(workspace.workspace_id),
                replacementId
            );
        }

        // Validate personal workspaces before deleting them.
        for (const workspace of personalWorkspaces) {
            const otherMembers = await client.query(
                `SELECT COUNT(*) AS total
                 FROM workspace_members
                 WHERE workspace_id = $1
                   AND user_id <> $2`,
                [workspace.workspace_id, userId]
            );

            if (Number(otherMembers.rows[0].total) > 0) {
                throw new Error(
                    `Personal workspace "${workspace.workspace_name}" ` +
                    'contains other members and must be resolved first.'
                );
            }
        }

        // Transfer organization creator ownership.
        for (const [organizationId, replacementId]
            of organizationOwners) {
            await client.query(
                `UPDATE organizations
                 SET created_by = $1
                 WHERE organization_id = $2`,
                [replacementId, organizationId]
            );
        }

        // Transfer workspace owner roles.
        for (const workspace of sharedWorkspaces) {
            const organizationId = Number(workspace.organization_id);

            if (organizationsToDelete.has(organizationId)) {
                continue;
            }

            if (workspace.workspace_role !== 'owner') continue;

            // If the departing user created the organization, use
            // its single designated replacement in all owned workspaces.
            // Otherwise, use the workspace's individual selection.
            const replacementId = organizationOwners.has(organizationId)
                ? organizationOwners.get(organizationId)
                : replacements.get(Number(workspace.workspace_id));

            await client.query(
                `UPDATE workspace_members
                 SET workspace_role = 'owner'
                 WHERE workspace_id = $1
                   AND user_id = $2`,
                [workspace.workspace_id, replacementId]
            );
        }

        // Delete the user's personal workspaces.
        for (const workspace of personalWorkspaces) {
            await client.query(
                `DELETE FROM workspaces
                 WHERE workspace_id = $1`,
                [workspace.workspace_id]
            );
        }

        // Transfer creator attribution and task assignments in all
        // surviving shared workspaces.
        for (const workspace of sharedWorkspaces) {
            const organizationId = Number(workspace.organization_id);

            if (organizationsToDelete.has(organizationId)) {
                continue;
            }

            const replacementId = replacements.get(
                Number(workspace.workspace_id)
            );

            await client.query(
                `UPDATE projects
                 SET created_by = $1
                 WHERE workspace_id = $2
                   AND created_by = $3`,
                [replacementId, workspace.workspace_id, userId]
            );

            await client.query(
                `UPDATE content_items
                 SET created_by = $1
                 WHERE workspace_id = $2
                   AND created_by = $3`,
                [replacementId, workspace.workspace_id, userId]
            );

            await client.query(
                `UPDATE tasks
                 SET created_by = $1
                 WHERE workspace_id = $2
                   AND created_by = $3`,
                [replacementId, workspace.workspace_id, userId]
            );

            await client.query(
                `UPDATE tasks
                 SET assigned_to = $1
                 WHERE workspace_id = $2
                   AND assigned_to = $3`,
                [replacementId, workspace.workspace_id, userId]
            );

            await client.query(
                `UPDATE content_history
                 SET changed_by = $1
                 WHERE changed_by = $2
                   AND content_id IN (
                       SELECT content_id
                       FROM content_items
                       WHERE workspace_id = $3
                   )`,
                [replacementId, userId, workspace.workspace_id]
            );
        }

        // Delete comments written by the departing user.
        await client.query(
            `DELETE FROM comments
             WHERE user_id = $1`,
            [userId]
        );

        // Delete organizations with no remaining members.
        // Their workspaces and associated content are removed by
        // the database's ON DELETE CASCADE constraints.
        for (const organizationId of organizationsToDelete) {
            await client.query(
                `DELETE FROM organizations
                 WHERE organization_id = $1`,
                [organizationId]
            );
        }

        // Remove any remaining workspace memberships.
        await client.query(
            `DELETE FROM workspace_members
             WHERE user_id = $1`,
            [userId]
        );

        // Verify that no remaining records reference the departing user.
        const remainingReferences = await client.query(
            `SELECT
                (SELECT COUNT(*) FROM organizations
                 WHERE created_by = $1) AS organizations,

                (SELECT COUNT(*) FROM projects
                 WHERE created_by = $1) AS projects,

                (SELECT COUNT(*) FROM content_items
                 WHERE created_by = $1) AS content_items,

                (SELECT COUNT(*) FROM tasks
                 WHERE created_by = $1) AS tasks_created,

                (SELECT COUNT(*) FROM tasks
                 WHERE assigned_to = $1) AS tasks_assigned,

                (SELECT COUNT(*) FROM content_history
                 WHERE changed_by = $1) AS content_history,

                (SELECT COUNT(*) FROM comments
                 WHERE user_id = $1) AS comments,

                (SELECT COUNT(*) FROM workspace_members
                 WHERE user_id = $1) AS memberships`,
            [userId]
        );

        const references = remainingReferences.rows[0];

        const hasReferences = Object.values(references).some(
            value => Number(value) > 0
        );

        if (hasReferences) {
            throw new Error(
                'Account deletion stopped because database records ' +
                'still reference this user. No changes were committed.'
            );
        }

        // Invalidate all sessions belonging to this account.
        await client.query(
            `DELETE FROM user_sessions
             WHERE sess::jsonb -> 'user' ->> 'user_id' = $1`,
            [String(userId)]
        );

        // Permanently delete the account.
        const deletionResult = await client.query(
            `DELETE FROM users
             WHERE user_id = $1`,
            [userId]
        );

        if (deletionResult.rowCount !== 1) {
            throw new Error('The account could not be deleted.');
        }

        await client.query('COMMIT');

        return {
            success: true,
            message: 'The account was successfully deleted.'
        };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export default {
    getDeletionOptions,
    deleteAccount
};