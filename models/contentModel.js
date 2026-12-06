import pool from '../database/db.js';

// Valid content statuses from the database schema.
const VALID_STATUSES = [
    'idea',
    'draft',
    'in_progress',
    'review',
    'approved',
    'scheduled',
    'published',
    'archived'
];

// Get all content items in a workspace.
// Only workspace members can retrieve content.
async function getContentByWorkspace(workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            ci.content_id,
            ci.workspace_id,
            ci.project_id,
            ci.title,
            ci.description,
            ci.content_type,
            ci.content_status,
            ci.due_date,
            ci.scheduled_at,
            ci.published_at,
            ci.created_by,
            ci.created_at,
            ci.updated_at,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name,
            p.project_name
         FROM content_items ci
         INNER JOIN workspace_members wm
            ON ci.workspace_id = wm.workspace_id
         INNER JOIN users u
            ON ci.created_by = u.user_id
         LEFT JOIN projects p
            ON ci.project_id = p.project_id
           AND ci.workspace_id = p.workspace_id
         WHERE ci.workspace_id = $1
           AND wm.user_id = $2
         ORDER BY ci.created_at DESC`,
        [workspaceId, userId]
    );

    return result.rows;
}

// Get one content item.
// Only workspace members can retrieve it.
async function getContentById(contentId, workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            ci.*,
            u.first_name AS creator_first_name,
            u.last_name AS creator_last_name,
            p.project_name
         FROM content_items ci
         INNER JOIN workspace_members wm
            ON ci.workspace_id = wm.workspace_id
         INNER JOIN users u
            ON ci.created_by = u.user_id
         LEFT JOIN projects p
            ON ci.project_id = p.project_id
           AND ci.workspace_id = p.workspace_id
         WHERE ci.content_id = $1
           AND ci.workspace_id = $2
           AND wm.user_id = $3
         LIMIT 1`,
        [contentId, workspaceId, userId]
    );

    return result.rows[0] || null;
}

// Get projects available in a workspace.
// Only workspace members can retrieve the projects.
async function getProjectsForWorkspace(workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            p.project_id,
            p.project_name
         FROM projects p
         INNER JOIN workspace_members wm
            ON p.workspace_id = wm.workspace_id
         WHERE p.workspace_id = $1
           AND wm.user_id = $2
         ORDER BY p.project_name`,
        [workspaceId, userId]
    );

    return result.rows;
}

// Create a content item and its initial history entry.
// Both operations succeed or fail together.
async function createContent({
    workspaceId,
    userId,
    projectId,
    title,
    description,
    contentType,
    contentStatus = 'idea',
    dueDate,
    scheduledAt
}) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const result = await client.query(
            `INSERT INTO content_items (
                workspace_id,
                project_id,
                title,
                description,
                content_type,
                content_status,
                due_date,
                scheduled_at,
                created_by
            )
            SELECT
                $1, $3, $4, $5, $6, $7, $8, $9, $2
            WHERE EXISTS (
                SELECT 1
                FROM workspace_members
                WHERE workspace_id = $1
                  AND user_id = $2
            )
            AND (
                $3::integer IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM projects
                    WHERE project_id = $3
                      AND workspace_id = $1
                )
            )
            RETURNING *`,
            [
                workspaceId,
                userId,
                projectId || null,
                title,
                description || null,
                contentType,
                contentStatus,
                dueDate || null,
                scheduledAt || null
            ]
        );

        const content = result.rows[0];

        if (!content) {
            await client.query('ROLLBACK');
            return null;
        }

        // Record the initial content status.
        await client.query(
            `INSERT INTO content_history (
                content_id,
                changed_by,
                change_description,
                previous_status,
                new_status
            )
            VALUES ($1, $2, $3, $4, $5)`,
            [
                content.content_id,
                userId,
                'Content item created.',
                null,
                contentStatus
            ]
        );

        await client.query('COMMIT');

        return content;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Update a content item.
// Status changes are recorded in content history.
async function updateContent({
    contentId,
    workspaceId,
    userId,
    projectId,
    title,
    description,
    contentType,
    contentStatus,
    dueDate,
    scheduledAt,
    publishedAt
}) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const currentResult = await client.query(
            `SELECT ci.*
             FROM content_items ci
             INNER JOIN workspace_members wm
                ON ci.workspace_id = wm.workspace_id
             WHERE ci.content_id = $1
               AND ci.workspace_id = $2
               AND wm.user_id = $3
             FOR UPDATE OF ci`,
            [contentId, workspaceId, userId]
        );

        if (currentResult.rowCount === 0) {
            await client.query('ROLLBACK');
            return null;
        }

        const currentContent = currentResult.rows[0];

        // Verify that the selected project belongs to this workspace.
        if (projectId !== null && projectId !== undefined) {
            const projectResult = await client.query(
                `SELECT project_id
                 FROM projects
                 WHERE project_id = $1
                   AND workspace_id = $2`,
                [projectId, workspaceId]
            );

            if (projectResult.rowCount === 0) {
                throw new Error(
                    'The selected project does not belong to this workspace.'
                );
            }
        }

        // Validate the requested content status.
        if (!VALID_STATUSES.includes(contentStatus)) {
            throw new Error('Invalid content status.');
        }

        const updateResult = await client.query(
            `UPDATE content_items
             SET project_id = $4,
                 title = $5,
                 description = $6,
                 content_type = $7,
                 content_status = $8,
                 due_date = $9,
                 scheduled_at = $10,
                 published_at = $11,
                 updated_at = CURRENT_TIMESTAMP
             WHERE content_id = $1
               AND workspace_id = $2
               AND EXISTS (
                   SELECT 1
                   FROM workspace_members
                   WHERE workspace_id = $2
                     AND user_id = $3
               )
             RETURNING *`,
            [
                contentId,
                workspaceId,
                userId,
                projectId || null,
                title,
                description || null,
                contentType,
                contentStatus,
                dueDate || null,
                scheduledAt || null,
                publishedAt || null
            ]
        );

        const updatedContent = updateResult.rows[0];

        if (!updatedContent) {
            throw new Error('Unable to update content.');
        }

        // Record status changes in the history table.
        if (currentContent.content_status !== contentStatus) {
            await client.query(
                `INSERT INTO content_history (
                    content_id,
                    changed_by,
                    change_description,
                    previous_status,
                    new_status
                )
                VALUES ($1, $2, $3, $4, $5)`,
                [
                    contentId,
                    userId,
                    `Content status changed from ${currentContent.content_status} to ${contentStatus}.`,
                    currentContent.content_status,
                    contentStatus
                ]
            );
        }

        await client.query('COMMIT');

        return updatedContent;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Get the history of a content item.
// Only workspace members can view its history.
async function getContentHistory(contentId, workspaceId, userId) {
    const result = await pool.query(
        `SELECT
            ch.history_id,
            ch.content_id,
            ch.changed_by,
            ch.change_description,
            ch.previous_status,
            ch.new_status,
            ch.changed_at,
            u.first_name,
            u.last_name
         FROM content_history ch
         INNER JOIN content_items ci
            ON ch.content_id = ci.content_id
         INNER JOIN workspace_members wm
            ON ci.workspace_id = wm.workspace_id
         INNER JOIN users u
            ON ch.changed_by = u.user_id
         WHERE ch.content_id = $1
           AND ci.workspace_id = $2
           AND wm.user_id = $3
         ORDER BY ch.changed_at DESC`,
        [contentId, workspaceId, userId]
    );

    return result.rows;
}

// Delete a content item.
// Deletion is blocked when tasks or comments depend on it.
async function deleteContent(contentId, workspaceId, userId) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Verify workspace membership and lock the content item.
        const contentResult = await client.query(
            `SELECT ci.content_id
             FROM content_items ci
             INNER JOIN workspace_members wm
                ON ci.workspace_id = wm.workspace_id
             WHERE ci.content_id = $1
               AND ci.workspace_id = $2
               AND wm.user_id = $3
             FOR UPDATE OF ci`,
            [contentId, workspaceId, userId]
        );

        if (contentResult.rowCount === 0) {
            await client.query('ROLLBACK');
            return false;
        }

        // Check whether tasks depend on this content item.
        const taskResult = await client.query(
            `SELECT COUNT(*) AS total
             FROM tasks
             WHERE content_id = $1
               AND workspace_id = $2`,
            [contentId, workspaceId]
        );

        // Check whether comments depend directly on this content item.
        const commentResult = await client.query(
            `SELECT COUNT(*) AS total
             FROM comments
             WHERE content_id = $1
               AND workspace_id = $2`,
            [contentId, workspaceId]
        );

        const taskCount = Number(taskResult.rows[0].total);
        const commentCount = Number(commentResult.rows[0].total);

        if (taskCount > 0 || commentCount > 0) {
            const dependencies = [];

            if (taskCount > 0) {
                dependencies.push(`${taskCount} associated task(s)`);
            }

            if (commentCount > 0) {
                dependencies.push(`${commentCount} associated comment(s)`);
            }

            throw new Error(
                `This content item cannot be deleted because it has ` +
                `${dependencies.join(' and ')}. Resolve those items first.`
            );
        }

        // Delete the content item.
        // Content history and platform records are removed by
        // their ON DELETE CASCADE constraints.
        const deletionResult = await client.query(
            `DELETE FROM content_items
             WHERE content_id = $1
               AND workspace_id = $2
             RETURNING content_id`,
            [contentId, workspaceId]
        );

        if (deletionResult.rowCount !== 1) {
            throw new Error('Unable to delete this content item.');
        }

        await client.query('COMMIT');

        return true;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export default {
    getContentByWorkspace,
    getContentById,
    getProjectsForWorkspace,
    createContent,
    updateContent,
    getContentHistory,
    deleteContent
};