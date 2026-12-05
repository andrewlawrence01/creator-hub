import workspaceModel from '../models/workspaceModel.js';

// Display workspace details
async function showWorkspaceDetails(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const userId = req.session.user.user_id;

    // Validate workspace ID
    if (!Number.isInteger(workspaceId) || workspaceId <= 0) {
        return res.status(400).render('error', {
            user: req.session.user,
            statusCode: 400,
            message: 'The workspace ID is invalid.'
        });
    }

    try {
        // Retrieve workspace only if the user is a member
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        // Prevent unauthorized workspace access
        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'The workspace could not be found, or you do not have access to it.'
            });
        }

        res.render('workspaces/details', {
            user: req.session.user,
            workspace
        });

    } catch (error) {
        console.error('Workspace details error:', error);

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'We were unable to load this workspace. Please try again.'
        });
    }
}

export default {
    showWorkspaceDetails
};