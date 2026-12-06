import express from 'express';

import taskController from '../controllers/taskController.js';
import requireAuth from '../middleware/requireAuth.js';
import csrfProtection from '../middleware/csrfProtection.js';

const router = express.Router();

router.use(requireAuth);
router.use(csrfProtection);

// Task listing and creation.
router.get('/:workspaceId/tasks', taskController.showTasks);
router.get('/:workspaceId/tasks/create', taskController.showCreateTask);
router.post('/:workspaceId/tasks/create', taskController.createTask);

// Individual task routes.
router.get('/:workspaceId/tasks/:taskId', taskController.showTaskDetails);
router.get('/:workspaceId/tasks/:taskId/edit', taskController.showEditTask);
router.post('/:workspaceId/tasks/:taskId/edit', taskController.editTask);
router.post('/:workspaceId/tasks/:taskId/delete', taskController.deleteTask);

export default router;