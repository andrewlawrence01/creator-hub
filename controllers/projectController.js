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

export default {
    showProjects,
    showCreateProject,
    createProject
};