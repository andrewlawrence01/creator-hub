import express from 'express';

import commentController from '../controllers/commentController.js';
import requireAuth from '../middleware/requireAuth.js';
import csrfProtection from '../middleware/csrfProtection.js';

const router = express.Router();

router.use(requireAuth);
router.use(csrfProtection);

// Comments attached to tasks, projects, or content items.
router.get(
    '/:workspaceId/comments/:targetType/:targetId',
    commentController.showComments
);

router.post(
    '/:workspaceId/comments/:targetType/:targetId',
    commentController.createComment
);

// Individual comment editing and deletion.
router.get(
    '/:workspaceId/comments/:commentId/edit',
    commentController.showEditComment
);

router.post(
    '/:workspaceId/comments/:commentId/edit',
    commentController.editComment
);

router.post(
    '/:workspaceId/comments/:commentId/delete',
    commentController.deleteComment
);

export default router;