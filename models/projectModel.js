import pool from '../database/db.js';

// Get all projects in a workspace
// Only workspace members can retrieve projects.
async function getProjectsByWorkspace(workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            p.project_id,
            p.workspace_id,
            p.project_name,
            p.description,
            p.project_status,
            p.start_date,
            p.target_date,
            p.created_by,
            p.created_at,
            p.updated_at,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name
         FROM projects p
         INNER JOIN workspace_members wm
            ON p.workspace_id = wm.workspace_id
         INNER JOIN users u
            ON p.created_by = u.user_id
         WHERE p.workspace_id = $1
           AND wm.user_id = $2
         ORDER BY p.created_at DESC`,
        [workspaceId, userId]
    );

    return result.rows;
}

// Get one project
// Verify workspace membership before returning it.
async function getProjectById(projectId, workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            p.*,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name
         FROM projects p
         INNER JOIN workspace_members wm
            ON p.workspace_id = wm.workspace_id
         INNER JOIN users u
            ON p.created_by = u.user_id
         WHERE p.project_id = $1
           AND p.workspace_id = $2
           AND wm.user_id = $3
         LIMIT 1`,
        [projectId, workspaceId, userId]
    );

    return result.rows[0] || null;
}

// Create a project
// Only workspace members can create projects.
async function createProject(
    workspaceId,
    userId,
    projectName,
    description,
    projectStatus,
    startDate,
    targetDate
) {
    const result = await pool.query(
        `INSERT INTO projects (
            workspace_id,
            project_name,
            description,
            project_status,
            start_date,
            target_date,
            created_by
        )
        SELECT $1, $3, $4, $5, $6, $7, $2
        WHERE EXISTS (
            SELECT 1
            FROM workspace_members
            WHERE workspace_id = $1
              AND user_id = $2
        )
        RETURNING *`,
        [
            workspaceId,
            userId,
            projectName,
            description || null,
            projectStatus || 'planning',
            startDate || null,
            targetDate || null
        ]
    );

    return result.rows[0] || null;
}

// Update a project
// Only workspace members can update projects.
async function updateProject(
    projectId,
    workspaceId,
    userId,
    projectName,
    description,
    projectStatus,
    startDate,
    targetDate
) {
    const result = await pool.query(
        `UPDATE projects
         SET
            project_name = $4,
            description = $5,
            project_status = $6,
            start_date = $7,
            target_date = $8,
            updated_at = CURRENT_TIMESTAMP
         WHERE project_id = $1
           AND workspace_id = $2
           AND EXISTS (
                SELECT 1
                FROM workspace_members
                WHERE workspace_id = $2
                  AND user_id = $3
           )
         RETURNING *`,
        [
            projectId,
            workspaceId,
            userId,
            projectName,
            description || null,
            projectStatus,
            startDate || null,
            targetDate || null
        ]
    );

    return result.rows[0] || null;
}

// Delete a project
// Only workspace members can delete projects.
async function deleteProject(projectId, workspaceId, userId) {
    const result = await pool.query(
        `DELETE FROM projects
         WHERE project_id = $1
           AND workspace_id = $2
           AND EXISTS (
                SELECT 1
                FROM workspace_members
                WHERE workspace_id = $2
                  AND user_id = $3
           )
         RETURNING project_id`,
        [projectId, workspaceId, userId]
    );

    return result.rowCount > 0;
}

export default {
    getProjectsByWorkspace,
    getProjectById,
    createProject,
    updateProject,
    deleteProject
};