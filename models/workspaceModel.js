import pool from '../database/db.js';

// Get all workspaces belonging to a user
async function getWorkspacesByUser(userId) {
    const result = await pool.query(
        `SELECT
            w.workspace_id,
            w.workspace_name,
            w.workspace_type,
            w.organization_id,
            o.organization_name,
            wm.workspace_role
         FROM workspace_members wm
         INNER JOIN workspaces w
            ON wm.workspace_id = w.workspace_id
         LEFT JOIN organizations o
            ON w.organization_id = o.organization_id
         WHERE wm.user_id = $1
         ORDER BY w.workspace_id ASC`,
        [userId]
    );

    return result.rows;
}

// Get one workspace, provided the user is a member
async function getWorkspaceById(workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            w.workspace_id,
            w.workspace_name,
            w.workspace_type,
            w.organization_id,
            o.organization_name,
            wm.workspace_role,
            w.created_at
         FROM workspaces w
         INNER JOIN workspace_members wm
            ON w.workspace_id = wm.workspace_id
         LEFT JOIN organizations o
            ON w.organization_id = o.organization_id
         WHERE w.workspace_id = $1
           AND wm.user_id = $2
         LIMIT 1`,
        [workspaceId, userId]
    );

    return result.rows[0] || null;
}

// List members of a workspace. Only call after confirming the requester is a member.
async function getWorkspaceMembers(workspaceId) {
    const result = await pool.query(
        `SELECT
            u.user_id,
            u.first_name,
            u.last_name,
            u.email,
            wm.workspace_role,
            wm.joined_at
         FROM workspace_members wm
         INNER JOIN users u ON u.user_id = wm.user_id
         WHERE wm.workspace_id = $1
         ORDER BY
            CASE wm.workspace_role
                WHEN 'owner' THEN 1
                WHEN 'admin' THEN 2
                WHEN 'editor' THEN 3
                ELSE 4
            END,
            u.last_name,
            u.first_name`,
        [workspaceId]
    );

    return result.rows;
}

// Add an existing registered user to a workspace.
async function addWorkspaceMember(workspaceId, email, workspaceRole) {
    const userResult = await pool.query(
        `SELECT user_id, first_name, last_name, email
         FROM users
         WHERE LOWER(email) = LOWER($1)
         LIMIT 1`,
        [email]
    );

    if (userResult.rowCount === 0) {
        return { status: 'user_not_found' };
    }

    const member = userResult.rows[0];

    try {
        await pool.query(
            `INSERT INTO workspace_members (
                workspace_id,
                user_id,
                workspace_role
             )
             VALUES ($1, $2, $3)`,
            [workspaceId, member.user_id, workspaceRole]
        );
    } catch (error) {
        if (error.code === '23505') {
            return { status: 'already_member' };
        }
        throw error;
    }

    return { status: 'added', member };
}

// Change a member's workspace role. Ownership cannot be reassigned here.
async function updateWorkspaceMemberRole(workspaceId, userId, workspaceRole) {
    const result = await pool.query(
        `UPDATE workspace_members
         SET workspace_role = $3
         WHERE workspace_id = $1
           AND user_id = $2
           AND workspace_role <> 'owner'
         RETURNING user_id, workspace_role`,
        [workspaceId, userId, workspaceRole]
    );

    return result.rowCount > 0;
}

// Remove a member, but never remove the workspace owner through this action.
async function removeWorkspaceMember(workspaceId, userId) {
    const result = await pool.query(
        `DELETE FROM workspace_members
         WHERE workspace_id = $1
           AND user_id = $2
           AND workspace_role <> 'owner'
         RETURNING user_id`,
        [workspaceId, userId]
    );

    return result.rowCount > 0;
}

// Create a new workspace
async function createWorkspace(userId, workspaceName, workspaceType) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        let organizationId = null;

        // Create an organization when requested
        if (workspaceType === 'organization') {
            const organizationResult = await client.query(
                `INSERT INTO organizations (
                    organization_name,
                    created_by
                )
                VALUES ($1, $2)
                RETURNING organization_id`,
                [workspaceName, userId]
            );

            organizationId = organizationResult.rows[0].organization_id;
        }

        // Create the workspace
        const workspaceResult = await client.query(
            `INSERT INTO workspaces (
                organization_id,
                workspace_name,
                workspace_type
            )
            VALUES ($1, $2, $3)
            RETURNING workspace_id`,
            [organizationId, workspaceName, workspaceType]
        );

        const workspaceId = workspaceResult.rows[0].workspace_id;

        // Make the creator the workspace owner
        await client.query(
            `INSERT INTO workspace_members (
                workspace_id,
                user_id,
                workspace_role
            )
            VALUES ($1, $2, 'owner')`,
            [workspaceId, userId]
        );

        await client.query('COMMIT');

        return {
            workspace_id: workspaceId,
            workspace_name: workspaceName,
            workspace_type: workspaceType
        };

    } catch (error) {
        await client.query('ROLLBACK');
        throw error;

    } finally {
        client.release();
    }
}

export default {
    getWorkspacesByUser,
    getWorkspaceById,
    getWorkspaceMembers,
    addWorkspaceMember,
    updateWorkspaceMemberRole,
    removeWorkspaceMember,
    createWorkspace
};