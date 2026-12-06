import pool from '../database/db.js';

const TARGET_TYPES = ['task', 'project', 'content'];

function getTargetColumn(targetType) {
    const columns = {
        task: 'task_id',
        project: 'project_id',
        content: 'content_id'
    };

    return columns[targetType] || null;
}

// Verify a target exists in the workspace.
async function getTargetDetails(workspaceId, userId, targetType, targetId) {
    const column = getTargetColumn(targetType);

    if (!column) return null;

    const queries = {
        task: `
            SELECT task_id AS target_id, task_title AS target_title
            FROM tasks
            WHERE task_id = $1 AND workspace_id = $2
        `,
        project: `
            SELECT project_id AS target_id, project_name AS target_title
            FROM projects
            WHERE project_id = $1 AND workspace_id = $2
        `,
        content: `
            SELECT content_id AS target_id, title AS target_title
            FROM content_items
            WHERE content_id = $1 AND workspace_id = $2
        `
    };

    const membership = await pool.query(
        `SELECT 1 FROM workspace_members
         WHERE workspace_id = $1 AND user_id = $2`,
        [workspaceId, userId]
    );

    if (membership.rowCount === 0) return null;

    const result = await pool.query(
        queries[targetType],
        [targetId, workspaceId]
    );

    return result.rows[0] || null;
}

// Get comments for a task, project, or content item.
async function getComments({
    workspaceId,
    userId,
    taskId = null,
    projectId = null,
    contentId = null
}) {
    const targets = [taskId, projectId, contentId].filter(
        value => value !== null && value !== undefined
    );

    if (targets.length !== 1) {
        throw new Error('Exactly one comment target is required.');
    }

    const result = await pool.query(
        `SELECT
            c.comment_id,
            c.workspace_id,
            c.project_id,
            c.content_id,
            c.task_id,
            c.user_id,
            c.comment_text,
            c.created_at,
            c.updated_at,
            u.first_name,
            u.last_name
         FROM comments c
         INNER JOIN users u ON c.user_id = u.user_id
         INNER JOIN workspace_members wm
            ON c.workspace_id = wm.workspace_id
         WHERE c.workspace_id = $1
           AND wm.user_id = $2
           AND (
                ($3::INTEGER IS NOT NULL AND c.task_id = $3)
                OR ($4::INTEGER IS NOT NULL AND c.project_id = $4)
                OR ($5::INTEGER IS NOT NULL AND c.content_id = $5)
           )
         ORDER BY c.created_at ASC`,
        [workspaceId, userId, taskId, projectId, contentId]
    );

    return result.rows;
}

// Get one comment belonging to a workspace.
async function getCommentById(commentId, workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            c.*,
            u.first_name,
            u.last_name,
            wm.workspace_role
         FROM comments c
         INNER JOIN users u ON c.user_id = u.user_id
         INNER JOIN workspace_members wm
            ON c.workspace_id = wm.workspace_id
         WHERE c.comment_id = $1
           AND c.workspace_id = $2
           AND wm.user_id = $3
         LIMIT 1`,
        [commentId, workspaceId, userId]
    );

    return result.rows[0] || null;
}

// Create a comment after validating membership and target.
async function createComment({
    workspaceId,
    userId,
    commentText,
    taskId = null,
    projectId = null,
    contentId = null
}) {
    const targets = [taskId, projectId, contentId].filter(
        value => value !== null && value !== undefined
    );

    if (targets.length !== 1) return null;

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const membership = await client.query(
            `SELECT 1
             FROM workspace_members
             WHERE workspace_id = $1 AND user_id = $2`,
            [workspaceId, userId]
        );

        if (membership.rowCount === 0) {
            await client.query('ROLLBACK');
            return null;
        }

        let targetResult;

        if (taskId !== null) {
            targetResult = await client.query(
                `SELECT task_id FROM tasks
                 WHERE task_id = $1 AND workspace_id = $2`,
                [taskId, workspaceId]
            );
        } else if (projectId !== null) {
            targetResult = await client.query(
                `SELECT project_id FROM projects
                 WHERE project_id = $1 AND workspace_id = $2`,
                [projectId, workspaceId]
            );
        } else {
            targetResult = await client.query(
                `SELECT content_id FROM content_items
                 WHERE content_id = $1 AND workspace_id = $2`,
                [contentId, workspaceId]
            );
        }

        if (targetResult.rowCount === 0) {
            await client.query('ROLLBACK');
            return null;
        }

        const result = await client.query(
            `INSERT INTO comments (
                workspace_id,
                project_id,
                content_id,
                task_id,
                user_id,
                comment_text
             )
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [
                workspaceId,
                projectId,
                contentId,
                taskId,
                userId,
                commentText
            ]
        );

        await client.query('COMMIT');
        return result.rows[0];
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Authors and workspace owners/admins can edit comments.
async function updateComment(
    commentId,
    workspaceId,
    userId,
    commentText
) {
    const result = await pool.query(
        `UPDATE comments c
         SET
            comment_text = $4,
            updated_at = CURRENT_TIMESTAMP
         WHERE c.comment_id = $1
           AND c.workspace_id = $2
           AND (
                c.user_id = $3
                OR EXISTS (
                    SELECT 1
                    FROM workspace_members wm
                    WHERE wm.workspace_id = c.workspace_id
                      AND wm.user_id = $3
                      AND wm.workspace_role IN ('owner', 'admin')
                )
           )
         RETURNING c.*`,
        [commentId, workspaceId, userId, commentText]
    );

    return result.rows[0] || null;
}

// Authors and workspace owners/admins can delete comments.
async function deleteComment(commentId, workspaceId, userId) {
    const result = await pool.query(
        `DELETE FROM comments c
         WHERE c.comment_id = $1
           AND c.workspace_id = $2
           AND (
                c.user_id = $3
                OR EXISTS (
                    SELECT 1
                    FROM workspace_members wm
                    WHERE wm.workspace_id = c.workspace_id
                      AND wm.user_id = $3
                      AND wm.workspace_role IN ('owner', 'admin')
                )
           )
         RETURNING c.comment_id`,
        [commentId, workspaceId, userId]
    );

    return result.rowCount > 0;
}

export default {
    getTargetDetails,
    getComments,
    getCommentById,
    createComment,
    updateComment,
    deleteComment
};