import projectModel from '../models/projectModel.js';
import workspaceModel from '../models/workspaceModel.js';

// Display projects for a workspace
async function showProjects(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const userId = req.session.user.user_id;

    if (!Number.isInteger(workspaceId) || workspaceId <= 0) {
        return res.status(400).send('Invalid workspace ID.');
    }

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send('Workspace not found.');
        }

        const projects = await projectModel.getProjectsByWorkspace(
            workspaceId,
            userId
        );

        res.render('projects/index', {
            user: req.session.user,
            workspace,
            projects
        });
    } catch (error) {
        console.error('Show projects error:', error.message);
        res.status(500).send('Unable to load projects.');
    }
}


// Display details for one project
async function showProjectDetails(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const projectId = Number(req.params.projectId);
    const userId = req.session.user.user_id;

    if (
        !Number.isInteger(workspaceId) ||
        workspaceId <= 0 ||
        !Number.isInteger(projectId) ||
        projectId <= 0
    ) {
        return res.status(400).send('Invalid project or workspace ID.');
    }

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send('Workspace not found.');
        }

        const project = await projectModel.getProjectById(
            projectId,
            workspaceId,
            userId
        );

        if (!project) {
            return res.status(404).send('Project not found.');
        }

        res.render('projects/details', {
            user: req.session.user,
            workspace,
            project
        });
    } catch (error) {
        console.error('Project details error:', error.message);
        res.status(500).send('Unable to load project details.');
    }
}

// Display the create project form
async function showCreateProject(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const userId = req.session.user.user_id;

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send('Workspace not found.');
        }

        if (!canManageProjects(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to create projects.'
            });
        }

        res.render('projects/create', {
            user: req.session.user,
            workspace,
            errors: [],
            formData: {}
        });
    } catch (error) {
        console.error('Create project form error:', error.message);
        res.status(500).send('Unable to load project form.');
    }
}

// Create a project
async function createProject(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const userId = req.session.user.user_id;

    const {
        project_name,
        description,
        project_status,
        start_date,
        target_date
    } = req.body;

    const errors = [];

    if (!project_name || !project_name.trim()) {
        errors.push('Project name is required.');
    }

    if (project_name && project_name.trim().length > 150) {
        errors.push('Project name cannot exceed 150 characters.');
    }

    const validStatuses = [
        'planning',
        'active',
        'on_hold',
        'completed',
        'archived'
    ];

    if (project_status && !validStatuses.includes(project_status)) {
        errors.push('Please select a valid project status.');
    }

    if (start_date && target_date && start_date > target_date) {
        errors.push('The target date must be after the start date.');
    }

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send('Workspace not found.');
        }

        if (!canManageProjects(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to create projects.'
            });
        }

        if (errors.length > 0) {
            return res.status(400).render('projects/create', {
                user: req.session.user,
                workspace,
                errors,
                formData: req.body
            });
        }

        const project = await projectModel.createProject(
            workspaceId,
            userId,
            project_name.trim(),
            description,
            project_status || 'planning',
            start_date,
            target_date
        );

        if (!project) {
            return res.status(403).send('You cannot create a project in this workspace.');
        }

        res.redirect(`/workspaces/${workspaceId}/projects`);
    } catch (error) {
        console.error('Create project error:', error.message);
        res.status(500).send('Unable to create project.');
    }
}


// Check whether a workspace member can manage projects
function canManageProjects(workspace) {
    return ['owner', 'admin', 'editor'].includes(
        workspace.workspace_role
    );
}

// Display the edit project form
async function showEditProject(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const projectId = Number(req.params.projectId);
    const userId = req.session.user.user_id;

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send('Workspace not found.');
        }

        if (!canManageProjects(workspace)) {
            return res.status(403).send('You do not have permission to edit projects.');
        }

        const project = await projectModel.getProjectById(
            projectId,
            workspaceId,
            userId
        );

        if (!project) {
            return res.status(404).send('Project not found.');
        }

        res.render('projects/edit', {
            user: req.session.user,
            workspace,
            project,
            errors: []
        });
    } catch (error) {
        console.error('Edit project form error:', error.message);
        res.status(500).send('Unable to load the edit project form.');
    }
}

// Save project changes
async function editProject(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const projectId = Number(req.params.projectId);
    const userId = req.session.user.user_id;

    const {
        project_name,
        description,
        project_status,
        start_date,
        target_date
    } = req.body;

    const errors = [];

    const validStatuses = [
        'planning',
        'active',
        'on_hold',
        'completed',
        'archived'
    ];

    if (!project_name || !project_name.trim()) {
        errors.push('Project name is required.');
    }

    if (project_name && project_name.trim().length > 150) {
        errors.push('Project name cannot exceed 150 characters.');
    }

    if (!validStatuses.includes(project_status)) {
        errors.push('Please select a valid project status.');
    }

    if (start_date && target_date && start_date > target_date) {
        errors.push('The target date must be after the start date.');
    }

    try {
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).send('Workspace not found.');
        }

        if (!canManageProjects(workspace)) {
            return res.status(403).send('You do not have permission to edit projects.');
        }

        const project = await projectModel.getProjectById(
            projectId,
            workspaceId,
            userId
        );

        if (!project) {
            return res.status(404).send('Project not found.');
        }

        if (errors.length > 0) {
            return res.status(400).render('projects/edit', {
                user: req.session.user,
                workspace,
                project,
                errors
            });
        }

        const updatedProject = await projectModel.updateProject(
            projectId,
            workspaceId,
            userId,
            project_name.trim(),
            description,
            project_status,
            start_date,
            target_date
        );

        if (!updatedProject) {
            return res.status(404).send('Unable to update project.');
        }

        res.redirect(
            `/workspaces/${workspaceId}/projects/${projectId}`
        );
    } catch (error) {
        console.error('Update project error:', error.message);
        res.status(500).send('Unable to update project.');
    }
}


// Delete a project
async function deleteProject(req, res) {
    const workspaceId = Number(req.params.workspaceId);
    const projectId = Number(req.params.projectId);
    const userId = req.session.user.user_id;

    try {
        // Validate IDs
        if (
            !Number.isInteger(workspaceId) ||
            workspaceId <= 0 ||
            !Number.isInteger(projectId) ||
            projectId <= 0
        ) {
            return res.status(400).render('error', {
                user: req.session.user,
                statusCode: 400,
                message: 'The project or workspace ID is invalid.'
            });
        }

        // Verify workspace membership
        const workspace = await workspaceModel.getWorkspaceById(
            workspaceId,
            userId
        );

        if (!workspace) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'The workspace could not be found.'
            });
        }

        // Verify deletion permissions
        if (!canManageProjects(workspace)) {
            return res.status(403).render('error', {
                user: req.session.user,
                statusCode: 403,
                message: 'You do not have permission to delete projects.'
            });
        }

        // Verify that the project exists
        const project = await projectModel.getProjectById(
            projectId,
            workspaceId,
            userId
        );

        if (!project) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'The project could not be found.'
            });
        }

        // Delete the project
        const deleted = await projectModel.deleteProject(
            projectId,
            workspaceId,
            userId
        );

        if (!deleted) {
            return res.status(500).render('error', {
                user: req.session.user,
                statusCode: 500,
                message: 'Unable to delete this project. Please try again.'
            });
        }

        // Return to the workspace project list
        return res.redirect(
            `/workspaces/${workspaceId}/projects`
        );

    } catch (error) {
        console.error('Delete project error:', error);

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Something went wrong while deleting this project.'
        });
    }
}

export default {
    showProjects,
    showProjectDetails,
    showCreateProject,
    createProject,
    showEditProject,
    editProject,
    deleteProject
};