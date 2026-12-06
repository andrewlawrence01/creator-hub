import express from 'express';
import { body } from 'express-validator';

import requireAuth from '../middleware/requireAuth.js';
import csrfProtection from '../middleware/csrfProtection.js';
import accountController from '../controllers/accountController.js';

const router = express.Router();

router.use(requireAuth);
router.use(csrfProtection);

router.get('/delete', accountController.showDeleteAccount);

router.post(
    '/delete',
    [
        body('password')
    .isString()
    .withMessage('Enter a valid password.')
    .bail()
    .notEmpty()
    .withMessage('Enter your password to confirm account deletion.')
    ],
    accountController.deleteOwnAccount
);

export default router;