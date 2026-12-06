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
         LEFT JOIN organizations o ON w.organization_id = o.organization_id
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
async function deleteAccount({ userId, replacementsByWorkspace = {} }) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Serialize account deletions to protect the last-admin check.
        await client.query(
            'SELECT pg_advisory_xact_lock($1)',
            [741852963]
        );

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

        // Lock the departing user's memberships.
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
             FOR UPDATE OF wm`,
            [userId]
        );

        const personalWorkspaces = memberships.rows.filter(
            workspace => workspace.workspace_type === 'personal'
        );

        const sharedWorkspaces = memberships.rows.filter(
            workspace => workspace.workspace_type === 'organization'
        );

        // Identify organizations owned by the departing user.
        const organizations = await client.query(
            `SELECT organization_id, organization_name
             FROM organizations
             WHERE created_by = $1
             FOR UPDATE`,
            [userId]
        );

        const organizationsToDelete = new Set();

        // Validate and transfer organization ownership.
        for (const organization of organizations.rows) {
            const remainingMembers = await client.query(
                `SELECT DISTINCT wm.user_id
                 FROM workspace_members wm
                 JOIN workspaces w ON wm.workspace_id = w.workspace_id
                 WHERE w.organization_id = $1
                   AND wm.user_id <> $2`,
                [organization.organization_id, userId]
            );

            if (remainingMembers.rowCount === 0) {
                organizationsToDelete.add(organization.organization_id);
                continue;
            }

            const ownershipWorkspace = sharedWorkspaces.find(
                workspace =>
                    workspace.organization_id === organization.organization_id &&
                    workspace.workspace_role === 'owner'
            );

            if (!ownershipWorkspace) {
                throw new Error(
                    `Ownership of "${organization.organization_name}" ` +
                    'must be transferred before account deletion.'
                );
            }

            const replacementId =
                replacementsByWorkspace[ownershipWorkspace.workspace_id];

            const validReplacement = remainingMembers.rows.some(
                member => Number(member.user_id) === Number(replacementId)
            );

            if (!validReplacement) {
                throw new Error(
                    `Select an existing member as the new owner of ` +
                    `"${organization.organization_name}".`
                );
            }

            await client.query(
                `UPDATE organizations
                 SET created_by = $1
                 WHERE organization_id = $2`,
                [replacementId, organization.organization_id]
            );

            await client.query(
                `UPDATE workspace_members
                 SET workspace_role = 'owner'
                 WHERE workspace_id = $1
                   AND user_id = $2`,
                [ownershipWorkspace.workspace_id, replacementId]
            );
        }

        // Validate all shared-workspace replacements before changing data.
        for (const workspace of sharedWorkspaces) {
            if (organizationsToDelete.has(workspace.organization_id)) {
                continue;
            }

            const replacementId =
                replacementsByWorkspace[workspace.workspace_id];

            if (!replacementId) {
                throw new Error(
                    `Select a teammate for "${workspace.workspace_name}".`
                );
            }

            const replacement = await client.query(
                `SELECT 1
                 FROM workspace_members
                 WHERE workspace_id = $1
                   AND user_id = $2
                   AND user_id <> $3`,
                [workspace.workspace_id, replacementId, userId]
            );

            if (replacement.rowCount === 0) {
                throw new Error(
                    `The selected teammate does not belong to ` +
                    `"${workspace.workspace_name}".`
                );
            }
        }

        // Delete personal workspaces only if they have no other members.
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

            await client.query(
                `DELETE FROM workspaces
                 WHERE workspace_id = $1`,
                [workspace.workspace_id]
            );
        }

        // Transfer shared work attribution and task assignments.
        for (const workspace of sharedWorkspaces) {
            if (organizationsToDelete.has(workspace.organization_id)) {
                continue;
            }

            const replacementId =
                replacementsByWorkspace[workspace.workspace_id];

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
            `DELETE FROM comments WHERE user_id = $1`,
            [userId]
        );

        // Delete empty organizations and their associated workspaces.
        for (const organizationId of organizationsToDelete) {
            await client.query(
                `DELETE FROM organizations
                 WHERE organization_id = $1`,
                [organizationId]
            );
        }

        // Invalidate all sessions belonging to this account.
        await client.query(
            `DELETE FROM user_sessions
             WHERE sess::jsonb -> 'user' ->> 'user_id' = $1`,
            [String(userId)]
        );

        // Permanently delete the user account.
        await client.query(
            `DELETE FROM users WHERE user_id = $1`,
            [userId]
        );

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