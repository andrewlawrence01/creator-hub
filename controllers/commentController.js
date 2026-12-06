import commentModel from '../models/commentModel.js';
import workspaceModel from '../models/workspaceModel.js';

const MAX_COMMENT_LENGTH = 5000;
const MODERATOR_ROLES = ['owner', 'admin'];

const TARGET_CONFIG = {
    task: {
        parameter: 'taskId',
        column: 'task_id'
    },
    project: {
        parameter: 'projectId',
        column: 'project_id'
    },
    content: {
        parameter: 'contentId',
        column: 'content_id'
    }
};

function parsePositiveInteger(value) {
    const parsed = Number(value);

    return Number.isInteger(parsed) && parsed > 0
        ? parsed
        : null;
}

function canModerate(workspace) {
    return workspace &&
        MODERATOR_ROLES.includes(workspace.workspace_role);
}

function canModifyComment(comment, userId, workspace) {
    return comment &&
        (
            Number(comment.user_id) === Number(userId) ||
            canModerate(workspace)
        );
}

function getTargetUrl(workspaceId, targetType, targetId) {
    return `/workspaces/${workspaceId}/comments/${targetType}/${targetId}`;
}

function getCommentTarget(comment) {
    if (comment.task_id) {
        return {
            type: 'task',
            id: comment.task_id
        };
    }

    if (comment.project_id) {
        return {
            type: 'project',
            id: comment.project_id
        };
    }

    if (comment.content_id) {
        return {
            type: 'content',
            id: comment.content_id
        };
    }

    return null;
}

function renderError(res, user, statusCode, message) {
    return res.status(statusCode).render('error', {
        user,
        statusCode,
        message
    });
}

function validateCommentText(value) {
    const commentText = String(value || '').trim();
    const errors = [];

    if (!commentText) {
        errors.push('Comment text is required.');
    }

    if (commentText.length > MAX_COMMENT_LENGTH) {
        errors.push(
            `Comments cannot exceed ${MAX_COMMENT_LENGTH} characters.`
        );
    }

    return { commentText, errors };
}

async function getAuthorizedWorkspace(workspaceId, userId) {
    return workspaceModel.getWorkspaceById(workspaceId, userId);
}

// Display comments for a task, project, or content item.
async function showComments(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const targetType = req.params.targetType;
        const targetId = parsePositiveInteger(req.params.targetId);
        const userId = req.session.user.user_id;

        if (
            !workspaceId ||
            !targetId ||
            !TARGET_CONFIG[targetType]
        ) {
            return renderError(
                res, req.session.user, 400,
                'Invalid workspace or comment target.'
            );
        }

        const workspace = await getAuthorizedWorkspace(workspaceId, userId);

        if (!workspace) {
            return renderError(
                res, req.session.user, 404, 'Workspace not found.'
            );
        }

        const target = await commentModel.getTargetDetails(
            workspaceId,
            userId,
            targetType,
            targetId
        );

        if (!target) {
            return renderError(
                res, req.session.user, 404, 'The selected item was not found.'
            );
        }

        const targetConfig = TARGET_CONFIG[targetType];

        const comments = await commentModel.getComments({
            workspaceId,
            userId,
            [targetConfig.parameter]: targetId
        });

        res.render('comments/index', {
            user: req.session.user,
            workspace,
            target,
            targetType,
            targetId,
            comments,
            targetUrl: getTargetUrl(workspaceId, targetType, targetId),
            canModerate: canModerate(workspace)
        });
    } catch (error) {
        console.error('Error displaying comments:', error);

        return renderError(
            res, req.session.user, 500, 'Unable to load comments.'
        );
    }
}

// Create a comment.
async function createComment(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const targetType = req.params.targetType;
        const targetId = parsePositiveInteger(req.params.targetId);
        const userId = req.session.user.user_id;

        if (
            !workspaceId ||
            !targetId ||
            !TARGET_CONFIG[targetType]
        ) {
            return renderError(
                res, req.session.user, 400,
                'Invalid workspace or comment target.'
            );
        }

        const workspace = await getAuthorizedWorkspace(workspaceId, userId);

        if (!workspace) {
            return renderError(
                res, req.session.user, 404, 'Workspace not found.'
            );
        }

        const target = await commentModel.getTargetDetails(
            workspaceId,
            userId,
            targetType,
            targetId
        );

        if (!target) {
            return renderError(
                res, req.session.user, 404, 'The selected item was not found.'
            );
        }

        const { commentText, errors } = validateCommentText(
            req.body.comment_text
        );

        if (errors.length) {
            return res.status(400).render('comments/index', {
                user: req.session.user,
                workspace,
                target,
                targetType,
                targetId,
                comments: await commentModel.getComments({
                    workspaceId,
                    userId,
                    [TARGET_CONFIG[targetType].parameter]: targetId
                }),
                targetUrl: getTargetUrl(workspaceId, targetType, targetId),
                canModerate: canModerate(workspace),
                errors,
                formData: req.body
            });
        }

        const comment = await commentModel.createComment({
            workspaceId,
            userId,
            commentText,
            [TARGET_CONFIG[targetType].parameter]: targetId
        });

        if (!comment) {
            return renderError(
                res, req.session.user, 400,
                'The comment could not be created.'
            );
        }

        res.redirect(getTargetUrl(workspaceId, targetType, targetId));
    } catch (error) {
        console.error('Error creating comment:', error);

        return renderError(
            res, req.session.user, 500, 'Unable to create the comment.'
        );
    }
}

// Display the edit form.
async function showEditComment(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const commentId = parsePositiveInteger(req.params.commentId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !commentId) {
            return renderError(
                res, req.session.user, 400, 'Invalid workspace or comment.'
            );
        }

        const workspace = await getAuthorizedWorkspace(workspaceId, userId);

        if (!workspace) {
            return renderError(
                res, req.session.user, 404, 'Workspace not found.'
            );
        }

        const comment = await commentModel.getCommentById(
            commentId,
            workspaceId,
            userId
        );

        if (!comment) {
            return renderError(
                res, req.session.user, 404, 'Comment not found.'
            );
        }

        if (!canModifyComment(comment, userId, workspace)) {
            return renderError(
                res, req.session.user, 403,
                'You do not have permission to edit this comment.'
            );
        }

        const target = getCommentTarget(comment);

        if (!target) {
            return renderError(
                res, req.session.user, 400,
                'The comment does not have a valid target.'
            );
        }

        res.render('comments/edit', {
            user: req.session.user,
            workspace,
            comment,
            targetUrl: getTargetUrl(
                workspaceId,
                target.type,
                target.id
            ),
            errors: []
        });
    } catch (error) {
        console.error('Error displaying comment edit form:', error);

        return renderError(
            res, req.session.user, 500,
            'Unable to load the comment editing form.'
        );
    }
}

// Update a comment.
async function editComment(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const commentId = parsePositiveInteger(req.params.commentId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !commentId) {
            return renderError(
                res, req.session.user, 400, 'Invalid workspace or comment.'
            );
        }

        const workspace = await getAuthorizedWorkspace(workspaceId, userId);

        if (!workspace) {
            return renderError(
                res, req.session.user, 404, 'Workspace not found.'
            );
        }

        const comment = await commentModel.getCommentById(
            commentId,
            workspaceId,
            userId
        );

        if (!comment) {
            return renderError(
                res, req.session.user, 404, 'Comment not found.'
            );
        }

        if (!canModifyComment(comment, userId, workspace)) {
            return renderError(
                res, req.session.user, 403,
                'You do not have permission to edit this comment.'
            );
        }

        const target = getCommentTarget(comment);
        const targetUrl = target
            ? getTargetUrl(workspaceId, target.type, target.id)
            : `/workspaces/${workspaceId}`;

        const { commentText, errors } = validateCommentText(
            req.body.comment_text
        );

        if (errors.length) {
            return res.status(400).render('comments/edit', {
                user: req.session.user,
                workspace,
                comment: {
                    ...comment,
                    comment_text: req.body.comment_text
                },
                targetUrl,
                errors
            });
        }

        const updated = await commentModel.updateComment(
            commentId,
            workspaceId,
            userId,
            commentText
        );

        if (!updated) {
            return renderError(
                res, req.session.user, 409,
                'The comment could not be updated.'
            );
        }

        res.redirect(targetUrl);
    } catch (error) {
        console.error('Error updating comment:', error);

        return renderError(
            res, req.session.user, 500, 'Unable to update the comment.'
        );
    }
}

// Delete a comment.
async function deleteComment(req, res) {
    try {
        const workspaceId = parsePositiveInteger(req.params.workspaceId);
        const commentId = parsePositiveInteger(req.params.commentId);
        const userId = req.session.user.user_id;

        if (!workspaceId || !commentId) {
            return renderError(
                res, req.session.user, 400, 'Invalid workspace or comment.'
            );
        }

        const workspace = await getAuthorizedWorkspace(workspaceId, userId);

        if (!workspace) {
            return renderError(
                res, req.session.user, 404, 'Workspace not found.'
            );
        }

        const comment = await commentModel.getCommentById(
            commentId,
            workspaceId,
            userId
        );

        if (!comment) {
            return renderError(
                res, req.session.user, 404, 'Comment not found.'
            );
        }

        if (!canModifyComment(comment, userId, workspace)) {
            return renderError(
                res, req.session.user, 403,
                'You do not have permission to delete this comment.'
            );
        }

        const target = getCommentTarget(comment);
        const targetUrl = target
            ? getTargetUrl(workspaceId, target.type, target.id)
            : `/workspaces/${workspaceId}`;

        const deleted = await commentModel.deleteComment(
            commentId,
            workspaceId,
            userId
        );

        if (!deleted) {
            return renderError(
                res, req.session.user, 409,
                'The comment could not be deleted.'
            );
        }

        res.redirect(targetUrl);
    } catch (error) {
        console.error('Error deleting comment:', error);

        return renderError(
            res, req.session.user, 500, 'Unable to delete the comment.'
        );
    }
}

export default {
    showComments,
    createComment,
    showEditComment,
    editComment,
    deleteComment
};