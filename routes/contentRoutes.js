import express from 'express';

import contentController from '../controllers/contentController.js';
import requireAuth from '../middleware/requireAuth.js';
import csrfProtection from '../middleware/csrfProtection.js';

const router = express.Router();

// Protect all content routes.
router.use(requireAuth);
router.use(csrfProtection);

// Content listing and creation.
router.get('/:workspaceId/content', contentController.showContent);
router.get('/:workspaceId/content/create', contentController.showCreateContent);
router.post('/:workspaceId/content/create', contentController.createContent);

// Individual content item routes.
router.get('/:workspaceId/content/:contentId', contentController.showContentDetails);
router.get('/:workspaceId/content/:contentId/edit', contentController.showEditContent);
router.post('/:workspaceId/content/:contentId/edit', contentController.editContent);
router.post('/:workspaceId/content/:contentId/delete', contentController.deleteContent);

export default router;