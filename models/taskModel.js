import pool from '../database/db.js';

// Get all tasks in a workspace.
// Only workspace members can retrieve tasks.
async function getTasksByWorkspace(workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            t.task_id,
            t.workspace_id,
            t.project_id,
            t.content_id,
            t.assigned_to,
            t.task_title,
            t.description,
            t.task_status,
            t.priority,
            t.due_date,
            t.created_by,
            t.created_at,
            t.updated_at,
            assignee.first_name AS assignee_first_name,
            assignee.last_name AS assignee_last_name,
            creator.first_name AS creator_first_name,
            creator.last_name AS creator_last_name,
            p.project_name,
            ci.title AS content_title
         FROM tasks t
         INNER JOIN workspace_members wm
            ON t.workspace_id = wm.workspace_id
         LEFT JOIN users assignee
            ON t.assigned_to = assignee.user_id
         INNER JOIN users creator
            ON t.created_by = creator.user_id
         LEFT JOIN projects p
            ON t.project_id = p.project_id
           AND t.workspace_id = p.workspace_id
         LEFT JOIN content_items ci
            ON t.content_id = ci.content_id
           AND t.workspace_id = ci.workspace_id
         WHERE t.workspace_id = $1
           AND wm.user_id = $2
         ORDER BY
            CASE t.task_status
                WHEN 'blocked' THEN 1
                WHEN 'review' THEN 2
                WHEN 'in_progress' THEN 3
                WHEN 'todo' THEN 4
                WHEN 'completed' THEN 5
                ELSE 6
            END,
            t.due_date ASC NULLS LAST,
            t.created_at DESC`,
        [workspaceId, userId]
    );

    return result.rows;
}

// Get one task.
// Verify workspace membership before returning it.
async function getTaskById(taskId, workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            t.*,
            assignee.first_name AS assignee_first_name,
            assignee.last_name AS assignee_last_name,
            creator.first_name AS creator_first_name,
            creator.last_name AS creator_last_name,
            p.project_name,
            ci.title AS content_title
         FROM tasks t
         INNER JOIN workspace_members wm
            ON t.workspace_id = wm.workspace_id
         LEFT JOIN users assignee
            ON t.assigned_to = assignee.user_id
         INNER JOIN users creator
            ON t.created_by = creator.user_id
         LEFT JOIN projects p
            ON t.project_id = p.project_id
           AND t.workspace_id = p.workspace_id
         LEFT JOIN content_items ci
            ON t.content_id = ci.content_id
           AND t.workspace_id = ci.workspace_id
         WHERE t.task_id = $1
           AND t.workspace_id = $2
           AND wm.user_id = $3
         LIMIT 1`,
        [taskId, workspaceId, userId]
    );

    return result.rows[0] || null;
}

// Get projects, content items, and members for task forms.
async function getTaskFormOptions(workspaceId, userId) {
    const membership = await pool.query(
        `SELECT workspace_id
         FROM workspace_members
         WHERE workspace_id = $1
           AND user_id = $2
         LIMIT 1`,
        [workspaceId, userId]
    );

    if (membership.rowCount === 0) {
        return null;
    }

    const [projectsResult, contentResult, membersResult] =
        await Promise.all([
            pool.query(
                `SELECT project_id, project_name
                 FROM projects
                 WHERE workspace_id = $1
                 ORDER BY project_name ASC`,
                [workspaceId]
            ),

            pool.query(
                `SELECT content_id, title
                 FROM content_items
                 WHERE workspace_id = $1
                 ORDER BY title ASC`,
                [workspaceId]
            ),

            pool.query(
                `SELECT
                    u.user_id,
                    u.first_name,
                    u.last_name
                 FROM workspace_members wm
                 INNER JOIN users u
                    ON wm.user_id = u.user_id
                 WHERE wm.workspace_id = $1
                 ORDER BY u.first_name ASC, u.last_name ASC`,
                [workspaceId]
            )
        ]);

    return {
        projects: projectsResult.rows,
        contentItems: contentResult.rows,
        members: membersResult.rows
    };
}

// Create a task.
// The creator and optional assignee must be workspace members.
// Any selected project or content item must belong to the workspace.
async function createTask({
    workspaceId,
    userId,
    taskTitle,
    description,
    projectId,
    contentId,
    assignedTo,
    taskStatus,
    priority,
    dueDate
}) {
    const result = await pool.query(
        `INSERT INTO tasks (
            workspace_id,
            project_id,
            content_id,
            assigned_to,
            task_title,
            description,
            task_status,
            priority,
            due_date,
            created_by
        )
        SELECT
            $1, $4, $5, $6, $7, $8, $9, $10, $11, $2
        WHERE
            EXISTS (
                SELECT 1
                FROM workspace_members
                WHERE workspace_id = $1
                  AND user_id = $2
            )
            AND (
                $4::INTEGER IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM projects
                    WHERE project_id = $4
                      AND workspace_id = $1
                )
            )
            AND (
                $5::INTEGER IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM content_items
                    WHERE content_id = $5
                      AND workspace_id = $1
                )
            )
            AND (
                $6::INTEGER IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM workspace_members
                    WHERE workspace_id = $1
                      AND user_id = $6
                )
            )
            AND ($4::INTEGER IS NOT NULL OR $5::INTEGER IS NOT NULL)
        RETURNING *`,
        [
            workspaceId,
            userId,
            null,
            projectId || null,
            contentId || null,
            assignedTo || null,
            taskTitle,
            description || null,
            taskStatus || 'todo',
            priority || 'medium',
            dueDate || null
        ]
    );

    return result.rows[0] || null;
}

// Update a task.
// Verify workspace membership and all selected relationships.
async function updateTask({
    taskId,
    workspaceId,
    userId,
    taskTitle,
    description,
    projectId,
    contentId,
    assignedTo,
    taskStatus,
    priority,
    dueDate
}) {
    const result = await pool.query(
        `UPDATE tasks
         SET
            project_id = $4,
            content_id = $5,
            assigned_to = $6,
            task_title = $7,
            description = $8,
            task_status = $9,
            priority = $10,
            due_date = $11,
            updated_at = CURRENT_TIMESTAMP
         WHERE task_id = $1
           AND workspace_id = $2
           AND EXISTS (
                SELECT 1
                FROM workspace_members
                WHERE workspace_id = $2
                  AND user_id = $3
           )
           AND (
                $4::INTEGER IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM projects
                    WHERE project_id = $4
                      AND workspace_id = $2
                )
           )
           AND (
                $5::INTEGER IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM content_items
                    WHERE content_id = $5
                      AND workspace_id = $2
                )
           )
           AND (
                $6::INTEGER IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM workspace_members
                    WHERE workspace_id = $2
                      AND user_id = $6
                )
           )
           AND ($4::INTEGER IS NOT NULL OR $5::INTEGER IS NOT NULL)
         RETURNING *`,
        [
            taskId,
            workspaceId,
            userId,
            projectId || null,
            contentId || null,
            assignedTo || null,
            taskTitle,
            description || null,
            taskStatus,
            priority,
            dueDate || null
        ]
    );

    return result.rows[0] || null;
}

// Delete a task.
// Related comments are removed through the database relationship
// when the task is deleted, if the FK uses its default behavior
// only when there are no related comments.
async function deleteTask(taskId, workspaceId, userId) {
    const result = await pool.query(
        `DELETE FROM tasks
         WHERE task_id = $1
           AND workspace_id = $2
           AND EXISTS (
                SELECT 1
                FROM workspace_members
                WHERE workspace_id = $2
                  AND user_id = $3
           )
         RETURNING task_id`,
        [taskId, workspaceId, userId]
    );

    return result.rowCount > 0;
}

export default {
    getTasksByWorkspace,
    getTaskById,
    getTaskFormOptions,
    createTask,
    updateTask,
    deleteTask
};