import express from 'express';
import { body } from 'express-validator';

import workspaceController from '../controllers/workspaceController.js';
import workspaceDetailsController from '../controllers/workspaceDetailsController.js';
import projectController from '../controllers/projectController.js';

import requireAuth from '../middleware/requireAuth.js';
import csrfProtection from '../middleware/csrfProtection.js';

const router = express.Router();

// Every workspace route requires authentication; POST requests also require CSRF.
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

router.post('/create', workspaceValidation, workspaceController.createWorkspace);

// Workspace member management. Only the workspace owner may perform these actions.
const memberValidation = [
    body('email')
        .trim()
        .isEmail()
        .withMessage('Enter a valid email address.')
        .normalizeEmail(),
    body('workspace_role')
        .isIn(['admin', 'editor', 'viewer'])
        .withMessage('Choose Admin, Editor, or Viewer.')
];

router.post(
    '/:workspaceId/members',
    memberValidation,
    workspaceDetailsController.addWorkspaceMember
);

router.post(
    '/:workspaceId/members/:userId/role',
    body('workspace_role')
        .isIn(['admin', 'editor', 'viewer'])
        .withMessage('Choose a valid workspace role.'),
    workspaceDetailsController.updateMemberRole
);

router.post(
    '/:workspaceId/members/:userId/remove',
    workspaceDetailsController.removeWorkspaceMember
);

// Project creation.
router.get('/:workspaceId/projects/create', projectController.showCreateProject);
router.post('/:workspaceId/projects/create', projectController.createProject);

// Project list.
router.get('/:workspaceId/projects', projectController.showProjects);

// Project editing.
router.get('/:workspaceId/projects/:projectId/edit', projectController.showEditProject);
router.post('/:workspaceId/projects/:projectId/edit', projectController.editProject);
router.post('/:workspaceId/projects/:projectId/delete', projectController.deleteProject);

// Individual project details. Keep after the more specific project routes.
router.get('/:workspaceId/projects/:projectId', projectController.showProjectDetails);

// Workspace details.
router.get('/:workspaceId', workspaceDetailsController.showWorkspaceDetails);

export default router;