import express from 'express';
import { body } from 'express-validator';

import workspaceController from '../controllers/workspaceController.js';
import workspaceDetailsController from '../controllers/workspaceDetailsController.js';
import projectController from '../controllers/projectController.js';

import requireAuth from '../middleware/requireAuth.js';

const router = express.Router();

router.use(requireAuth);

// Workspace creation
router.get('/create', workspaceController.showCreateWorkspace);

const workspaceValidation = [
    body('workspace_name')
        .trim()
        .notEmpty()
        .withMessage('Workspace name is required.')
        .isLength({ max: 100 })
        .withMessage('Workspace name cannot exceed 100 characters.'),

    body('workspace_type')
        .isIn(['personal', 'organization'])
        .withMessage('Please select a valid workspace type.')
];

router.post(
    '/create',
    workspaceValidation,
    workspaceController.createWorkspace
);


// Project routes

// Create project
router.get(
    '/:workspaceId/projects/create',
    projectController.showCreateProject
);

router.post(
    '/:workspaceId/projects/create',
    projectController.createProject
);

// View projects
router.get(
    '/:workspaceId/projects',
    projectController.showProjects
);

// Edit project routes
router.get(
    '/:workspaceId/projects/:projectId/edit',
    projectController.showEditProject
);

router.post(
    '/:workspaceId/projects/:projectId/edit',
    projectController.editProject
);

// Delete a project
router.post(
    '/:workspaceId/projects/:projectId/delete',
    projectController.deleteProject
);

// View individual project details
router.get(
    '/:workspaceId/projects/:projectId',
    projectController.showProjectDetails
);

// Edit project routes
router.get(
    '/:workspaceId/projects/:projectId/edit',
    projectController.showEditProject
);

router.post(
    '/:workspaceId/projects/:projectId/edit',
    projectController.editProject
);

// Delete a project
router.post(
    '/:workspaceId/projects/:projectId/delete',
    projectController.deleteProject
);

router.get(
    '/:workspaceId/projects/create',
    projectController.showCreateProject
);

router.post(
    '/:workspaceId/projects/create',
    projectController.createProject
);

// Workspace details
router.get(
    '/:workspaceId',
    workspaceDetailsController.showWorkspaceDetails
);

export default router;