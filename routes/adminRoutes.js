import express from 'express';

import requireAdmin from '../middleware/requireAdmin.js';
import csrfProtection from '../middleware/csrfProtection.js';
import adminController from '../controllers/adminController.js';

const router = express.Router();

router.use(requireAdmin);
router.use(csrfProtection);

router.get('/users', adminController.showUsers);

router.get(
    '/users/:userId/delete',
    adminController.showDeleteUser
);

router.post(
    '/users/:userId/delete',
    adminController.deleteUser
);

export default router;