import express from 'express';
import { body } from 'express-validator';

import workspaceController from '../controllers/workspaceController.js';
import workspaceDetailsController from '../controllers/workspaceDetailsController.js';
import projectController from '../controllers/projectController.js';

import requireAuth from '../middleware/requireAuth.js';
import csrfProtection from '../middleware/csrfProtection.js';

const router = express.Router();

// Every workspace and project route requires an authenticated user
// and a valid CSRF token for state-changing POST requests.
router.use(requireAuth);
router.use(csrfProtection);

// Workspace creation.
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

// Project creation.
router.get(
    '/:workspaceId/projects/create',
    projectController.showCreateProject
);

router.post(
    '/:workspaceId/projects/create',
    projectController.createProject
);

// Project list.
router.get(
    '/:workspaceId/projects',
    projectController.showProjects
);

// Project editing.
router.get(
    '/:workspaceId/projects/:projectId/edit',
    projectController.showEditProject
);

router.post(
    '/:workspaceId/projects/:projectId/edit',
    projectController.editProject
);

// Project deletion.
router.post(
    '/:workspaceId/projects/:projectId/delete',
    projectController.deleteProject
);

// Individual project details. Keep this after the more specific routes.
router.get(
    '/:workspaceId/projects/:projectId',
    projectController.showProjectDetails
);

// Workspace details.
router.get(
    '/:workspaceId',
    workspaceDetailsController.showWorkspaceDetails
);

export default router;