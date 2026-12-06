import contentModel from '../models/contentModel.js';
import workspaceModel from '../models/workspaceModel.js';

// Valid content types from the database schema.
const VALID_CONTENT_TYPES = [
    'video',
    'short_video',
    'social_post',
    'podcast',
    'article',
    'blog',
    'other'
];

// Valid content statuses from the database schema.
const VALID_CONTENT_STATUSES = [
    'idea',
    'draft',
    'in_progress',
    'review',
    'approved',
    'scheduled',
    'published',
    'archived'
];

// Only owners, admins, and editors can manage content.
function canManageContent(workspace) {
    return ['owner', 'admin', 'editor'].includes(
        workspace.workspace_role
    );
}

// Validate positive integer IDs.
function isValidId(id) {
    return Number.isInteger(id) && id > 0;
}

// Get the current user ID.
function getUserId(req) {
    return req.session.user.user_id;
}

// Display all content items in a workspace.
async function showContent(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId)) {
            return res.status(400).send('Invalid workspace ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        const contentItems = await contentModel.getContentByWorkspace(
            workspaceId,
            userId
        );

        return res.render('content/index', {
            user: req.session.user,
            workspace,
            contentItems
        });
    } catch (error) {
        console.error('Error displaying content:', error);
        return res.status(500).send(
            'An error occurred while loading content.'
        );
    }
}

// Display details and history for one content item.
async function showContentDetails(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const contentId = Number(req.params.contentId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId) || !isValidId(contentId)) {
            return res.status(400).send('Invalid workspace or content ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        const content = await contentModel.getContentById(
            contentId,
            workspaceId,
            userId
        );

        if (!content) {
            return res.status(404).send('Content item not found.');
        }

        const history = await contentModel.getContentHistory(
            contentId,
            workspaceId,
            userId
        );

        return res.render('content/details', {
            user: req.session.user,
            workspace,
            content,
            history
        });
    } catch (error) {
        console.error('Error displaying content details:', error);
        return res.status(500).send(
            'An error occurred while loading content details.'
        );
    }
}

// Display the create-content form.
async function showCreateContent(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId)) {
            return res.status(400).send('Invalid workspace ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        if (!canManageContent(workspace)) {
            return res.status(403).send(
                'You do not have permission to create content.'
            );
        }

        const projects = await contentModel.getProjectsForWorkspace(
            workspaceId,
            userId
        );

        return res.render('content/create', {
            user: req.session.user,
            workspace,
            projects,
            errors: [],
            formData: {}
        });
    } catch (error) {
        console.error('Error displaying create-content form:', error);
        return res.status(500).send(
            'An error occurred while loading the content form.'
        );
    }
}

// Process a new content item.
async function createContent(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId)) {
            return res.status(400).send('Invalid workspace ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        if (!canManageContent(workspace)) {
            return res.status(403).send(
                'You do not have permission to create content.'
            );
        }

        const {
            project_id,
            title,
            description,
            content_type,
            content_status,
            due_date,
            scheduled_at
        } = req.body;

        const errors = [];

        const parsedProjectId = project_id
            ? Number(project_id)
            : null;

        const contentStatus = content_status || 'idea';

        if (!title || !title.trim()) {
            errors.push('A content title is required.');
        } else if (title.trim().length > 200) {
            errors.push('The content title cannot exceed 200 characters.');
        }

        if (description && description.length > 5000) {
            errors.push('The description cannot exceed 5,000 characters.');
        }

        if (!VALID_CONTENT_TYPES.includes(content_type)) {
            errors.push('Select a valid content type.');
        }

        if (!VALID_CONTENT_STATUSES.includes(contentStatus)) {
            errors.push('Select a valid content status.');
        }

        if (
            parsedProjectId !== null &&
            !isValidId(parsedProjectId)
        ) {
            errors.push('Select a valid project.');
        }

        if (due_date && Number.isNaN(Date.parse(due_date))) {
            errors.push('Enter a valid due date.');
        }

        if (scheduled_at && Number.isNaN(Date.parse(scheduled_at))) {
            errors.push('Enter a valid scheduled date.');
        }

        const formData = {
            project_id,
            title,
            description,
            content_type,
            content_status: contentStatus,
            due_date,
            scheduled_at
        };

        if (errors.length > 0) {
            const projects = await contentModel.getProjectsForWorkspace(
                workspaceId,
                userId
            );

            return res.status(400).render('content/create', {
                user: req.session.user,
                workspace,
                projects,
                errors,
                formData
            });
        }

        const content = await contentModel.createContent({
            workspaceId,
            userId,
            projectId: parsedProjectId,
            title: title.trim(),
            description: description?.trim(),
            contentType: content_type,
            contentStatus,
            dueDate: due_date || null,
            scheduledAt: scheduled_at || null
        });

        if (!content) {
            return res.status(403).send(
                'Unable to create content. Verify your workspace membership and selected project.'
            );
        }

        return res.redirect(
            `/workspaces/${workspaceId}/content/${content.content_id}`
        );
    } catch (error) {
        console.error('Error creating content:', error);
        return res.status(500).send(
            'An error occurred while creating the content item.'
        );
    }
}

// Display the edit-content form.
async function showEditContent(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const contentId = Number(req.params.contentId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId) || !isValidId(contentId)) {
            return res.status(400).send('Invalid workspace or content ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        if (!canManageContent(workspace)) {
            return res.status(403).send(
                'You do not have permission to edit content.'
            );
        }

        const content = await contentModel.getContentById(
            contentId,
            workspaceId,
            userId
        );

        if (!content) {
            return res.status(404).send('Content item not found.');
        }

        const projects = await contentModel.getProjectsForWorkspace(
            workspaceId,
            userId
        );

        return res.render('content/edit', {
            user: req.session.user,
            workspace,
            content,
            projects,
            errors: []
        });
    } catch (error) {
        console.error('Error displaying edit-content form:', error);
        return res.status(500).send(
            'An error occurred while loading the edit form.'
        );
    }
}

// Process content updates.
async function editContent(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const contentId = Number(req.params.contentId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId) || !isValidId(contentId)) {
            return res.status(400).send('Invalid workspace or content ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        if (!canManageContent(workspace)) {
            return res.status(403).send(
                'You do not have permission to edit content.'
            );
        }

        const content = await contentModel.getContentById(
            contentId,
            workspaceId,
            userId
        );

        if (!content) {
            return res.status(404).send('Content item not found.');
        }

        const {
            project_id,
            title,
            description,
            content_type,
            content_status,
            due_date,
            scheduled_at,
            published_at
        } = req.body;

        const parsedProjectId = project_id
            ? Number(project_id)
            : null;

        const errors = [];

        if (!title || !title.trim()) {
            errors.push('A content title is required.');
        } else if (title.trim().length > 200) {
            errors.push('The content title cannot exceed 200 characters.');
        }

        if (description && description.length > 5000) {
            errors.push('The description cannot exceed 5,000 characters.');
        }

        if (!VALID_CONTENT_TYPES.includes(content_type)) {
            errors.push('Select a valid content type.');
        }

        if (!VALID_CONTENT_STATUSES.includes(content_status)) {
            errors.push('Select a valid content status.');
        }

        if (
            parsedProjectId !== null &&
            !isValidId(parsedProjectId)
        ) {
            errors.push('Select a valid project.');
        }

        if (due_date && Number.isNaN(Date.parse(due_date))) {
            errors.push('Enter a valid due date.');
        }

        if (scheduled_at && Number.isNaN(Date.parse(scheduled_at))) {
            errors.push('Enter a valid scheduled date.');
        }

        if (published_at && Number.isNaN(Date.parse(published_at))) {
            errors.push('Enter a valid published date.');
        }

        if (errors.length > 0) {
            const projects = await contentModel.getProjectsForWorkspace(
                workspaceId,
                userId
            );

            return res.status(400).render('content/edit', {
                user: req.session.user,
                workspace,
                content: {
                    ...content,
                    project_id: parsedProjectId,
                    title,
                    description,
                    content_type,
                    content_status,
                    due_date,
                    scheduled_at,
                    published_at
                },
                projects,
                errors
            });
        }

        const updatedContent = await contentModel.updateContent({
            contentId,
            workspaceId,
            userId,
            projectId: parsedProjectId,
            title: title.trim(),
            description: description?.trim(),
            contentType: content_type,
            contentStatus: content_status,
            dueDate: due_date || null,
            scheduledAt: scheduled_at || null,
            publishedAt: published_at || null
        });

        if (!updatedContent) {
            return res.status(404).send('Content item not found.');
        }

        return res.redirect(
            `/workspaces/${workspaceId}/content/${contentId}`
        );
    } catch (error) {
        console.error('Error updating content:', error);

        if (
            error.message ===
            'The selected project does not belong to this workspace.'
        ) {
            return res.status(400).send(error.message);
        }

        if (error.message === 'Invalid content status.') {
            return res.status(400).send(error.message);
        }

        return res.status(500).send(
            'An error occurred while updating the content item.'
        );
    }
}

// Delete a content item.
async function deleteContent(req, res) {
    try {
        const workspaceId = Number(req.params.workspaceId);
        const contentId = Number(req.params.contentId);
        const userId = getUserId(req);

        if (!isValidId(workspaceId) || !isValidId(contentId)) {
            return res.status(400).send('Invalid workspace or content ID.');
        }

        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send(
                'Workspace not found or you do not have access.'
            );
        }

        if (!canManageContent(workspace)) {
            return res.status(403).send(
                'You do not have permission to delete content.'
            );
        }

        const deleted = await contentModel.deleteContent(
            contentId,
            workspaceId,
            userId
        );

        if (!deleted) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'Content item not found.'
            });
        }

        return res.redirect(`/workspaces/${workspaceId}/content`);
    } catch (error) {
        console.error('Error deleting content:', error);

        if (error.message.includes(
            'This content item cannot be deleted'
        )) {
            return res.status(409).render('error', {
                user: req.session.user,
                statusCode: 409,
                message: error.message
            });
        }

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'An error occurred while deleting the content item.'
        });
    }
}

export default {
    showContent,
    showContentDetails,
    showCreateContent,
    createContent,
    showEditContent,
    editContent,
    deleteContent
};