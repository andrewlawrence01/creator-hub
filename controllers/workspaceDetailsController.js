import { validationResult } from 'express-validator';
import workspaceModel from '../models/workspaceModel.js';

const MANAGEABLE_ROLES = ['admin', 'editor', 'viewer'];

function validWorkspaceId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

async function renderWorkspacePage(req, res, workspaceId, options = {}) {
    const userId = req.session.user.user_id;
    const workspace = await workspaceModel.getWorkspaceById(workspaceId, userId);

    if (!workspace) {
        return res.status(404).render('error', {
            user: req.session.user,
            statusCode: 404,
            message: 'The workspace could not be found, or you do not have access to it.'
        });
    }

    const members = await workspaceModel.getWorkspaceMembers(workspaceId);

    return res.status(options.statusCode || 200).render('workspaces/details', {
        user: req.session.user,
        workspace,
        members,
        errors: options.errors || [],
        successMessage: options.successMessage || '',
        formData: options.formData || {}
    });
}

function requireOwner(workspace) {
    return workspace.workspace_role === 'owner';
}

// Display workspace details and the current member list.
async function showWorkspaceDetails(req, res) {
    const workspaceId = validWorkspaceId(req.params.workspaceId);

    if (!workspaceId) {
        return res.status(400).render('error', {
            user: req.session.user,
            statusCode: 400,
            message: 'The workspace ID is invalid.'
        });
    }

    try {
        return await renderWorkspacePage(req, res, workspaceId, {
            successMessage: req.query.member === 'added'
                ? 'Workspace member added successfully.'
                : req.query.member === 'updated'
                    ? 'Workspace member role updated.'
                    : req.query.member === 'removed'
                        ? 'Workspace member removed.'
                        : ''
        });
    } catch (error) {
        console.error('Workspace details error:', error.message);
        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'We were unable to load this workspace. Please try again.'
        });
    }
}

// Add an existing CreatorHub account to this workspace.
async function addWorkspaceMember(req, res) {
    const workspaceId = validWorkspaceId(req.params.workspaceId);
    if (!workspaceId) return res.status(400).send('Invalid workspace ID.');

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            req.session.user.user_id
        );

        if (!workspace) return res.status(404).send('Workspace not found.');
        if (!requireOwner(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'Only the workspace owner can manage workspace members.'
            });
        }

        const validation = validationResult(req);
        if (!validation.isEmpty()) {
            return await renderWorkspacePage(req, res, workspaceId, {
                statusCode: 400,
                errors: validation.array().map(item => item.msg),
                formData: req.body
            });
        }

        const result = await workspaceModel.addWorkspaceMember(
            workspaceId,
            req.body.email.trim(),
            req.body.workspace_role
        );

        if (result.status === 'user_not_found') {
            return await renderWorkspacePage(req, res, workspaceId, {
                statusCode: 404,
                errors: ['No CreatorHub account was found with that email address.'],
                formData: req.body
            });
        }

        if (result.status === 'already_member') {
            return await renderWorkspacePage(req, res, workspaceId, {
                statusCode: 409,
                errors: ['That user is already a member of this workspace.'],
                formData: req.body
            });
        }

        return res.redirect(`/workspaces/${workspaceId}?member=added`);
    } catch (error) {
        console.error('Add workspace member error:', error.message);
        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to add this workspace member. Please try again.'
        });
    }
}

// Update an existing member's role; only the owner can do this.
async function updateMemberRole(req, res) {
    const workspaceId = validWorkspaceId(req.params.workspaceId);
    const memberId = validWorkspaceId(req.params.userId);
    if (!workspaceId || !memberId) return res.status(400).send('Invalid workspace or member ID.');

    try {
        const workspace = await workspaceModel.getWorkspaceById(workspaceId, req.session.user.user_id);
        if (!workspace) return res.status(404).send('Workspace not found.');
        if (!requireOwner(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'Only the workspace owner can manage workspace members.'
            });
        }

        const role = req.body.workspace_role;
        if (!MANAGEABLE_ROLES.includes(role)) {
            return await renderWorkspacePage(req, res, workspaceId, {
                statusCode: 400,
                errors: ['Choose a valid member role.']
            });
        }

        const updated = await workspaceModel.updateWorkspaceMemberRole(workspaceId, memberId, role);
        if (!updated) {
            return await renderWorkspacePage(req, res, workspaceId, {
                statusCode: 404,
                errors: ['That member could not be updated. The workspace owner cannot be changed here.']
            });
        }

        return res.redirect(`/workspaces/${workspaceId}?member=updated`);
    } catch (error) {
        console.error('Update workspace member role error:', error.message);
        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to update this member. Please try again.'
        });
    }
}

// Remove a non-owner from the workspace.
async function removeWorkspaceMember(req, res) {
    const workspaceId = validWorkspaceId(req.params.workspaceId);
    const memberId = validWorkspaceId(req.params.userId);
    if (!workspaceId || !memberId) return res.status(400).send('Invalid workspace or member ID.');

    try {
        const workspace = await workspaceModel.getWorkspaceById(workspaceId, req.session.user.user_id);
        if (!workspace) return res.status(404).send('Workspace not found.');
        if (!requireOwner(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'Only the workspace owner can manage workspace members.'
            });
        }

        const removed = await workspaceModel.removeWorkspaceMember(workspaceId, memberId);
        if (!removed) {
            return await renderWorkspacePage(req, res, workspaceId, {
                statusCode: 404,
                errors: ['That member could not be removed. The workspace owner cannot be removed here.']
            });
        }

        return res.redirect(`/workspaces/${workspaceId}?member=removed`);
    } catch (error) {
        console.error('Remove workspace member error:', error.message);
        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to remove this member. Please try again.'
        });
    }
}

export default {
    showWorkspaceDetails,
    addWorkspaceMember,
    updateMemberRole,
    removeWorkspaceMember
};