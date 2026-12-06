import bcrypt from 'bcrypt';
import { validationResult } from 'express-validator';

import pool from '../database/db.js';
import accountModel from '../models/accountModel.js';

// Display the account-deletion page.
async function showDeleteAccount(req, res) {
    try {
        const userId = req.session.user.user_id;

        const [userResult, deletionOptions] = await Promise.all([
            pool.query(
                `SELECT user_id
                 FROM users
                 WHERE user_id = $1`,
                [userId]
            ),
            accountModel.getDeletionOptions(userId)
        ]);

        if (userResult.rowCount === 0) {
            return res.redirect('/auth/login');
        }

        return res.render('account/deletion', {
            user: req.session.user,
            personalWorkspaces: deletionOptions.personalWorkspaces,
            sharedWorkspaces: deletionOptions.sharedWorkspaces,
            errors: [],
            formData: {}
        });
    } catch (error) {
        console.error('Display account deletion error:', error.message);

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load account deletion settings.'
        });
    }
}

// Process a user's self-service account deletion.
async function deleteOwnAccount(req, res) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return renderDeletionPage(
            req,
            res,
            errors.array(),
            req.body
        );
    }

    const userId = req.session.user.user_id;
    const { password } = req.body;

    try {
        const userResult = await pool.query(
            `SELECT password_hash
             FROM users
             WHERE user_id = $1`,
            [userId]
        );

        if (userResult.rowCount === 0) {
            return res.redirect('/auth/login');
        }

        const passwordMatches = await bcrypt.compare(
            password,
            userResult.rows[0].password_hash
        );

        if (!passwordMatches) {
            return renderDeletionPage(
                req,
                res,
                [{ msg: 'Your password is incorrect.' }],
                req.body,
                401
            );
        }

        const replacementsByWorkspace =
            parseWorkspaceReplacements(req.body);

        // The model performs the permanent deletion transaction.
        await accountModel.deleteAccount({
            userId,
            replacementsByWorkspace
        });

        // The account has been deleted. Clear the browser session
        // even if the session store reports a cleanup error.
        await destroyCurrentSession(req).catch(error => {
            console.error(
                'Session cleanup after account deletion:',
                error.message
            );
        });

        res.clearCookie('creatorhub.sid');

        return res.redirect('/auth/register?accountDeleted=true');
    } catch (error) {
        console.error('Account deletion error:', error.message);

        return renderDeletionPage(
            req,
            res,
            [{
                msg: error.message ||
                    'Unable to delete your account.'
            }],
            req.body,
            400
        );
    }
}

// Reload the deletion page with errors and current selections.
async function renderDeletionPage(
    req,
    res,
    errors,
    formData,
    statusCode = 400
) {
    try {
        const deletionOptions = await accountModel.getDeletionOptions(
            req.session.user.user_id
        );

        return res.status(statusCode).render('account/deletion', {
            user: req.session.user,
            personalWorkspaces: deletionOptions.personalWorkspaces,
            sharedWorkspaces: deletionOptions.sharedWorkspaces,
            errors,
            formData
        });
    } catch (error) {
        console.error('Reload account deletion page error:', error.message);

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to reload account deletion settings.'
        });
    }
}

// Read workspace replacement selections from the submitted form.
function parseWorkspaceReplacements(body) {
    const replacements = {};

    for (const [key, value] of Object.entries(body)) {
        const match = key.match(/^replacement_(\d+)$/);

        if (!match) continue;

        const workspaceId = Number(match[1]);
        const replacementId = Number(value);

        if (
            !Number.isSafeInteger(workspaceId) ||
            workspaceId <= 0 ||
            !Number.isSafeInteger(replacementId) ||
            replacementId <= 0
        ) {
            throw new Error('Invalid teammate selection.');
        }

        replacements[workspaceId] = replacementId;
    }

    return replacements;
}

// Destroy the current session after account deletion.
function destroyCurrentSession(req) {
    return new Promise((resolve, reject) => {
        req.session.destroy(error => {
            if (error) reject(error);
            else resolve();
        });
    });
}

export default {
    showDeleteAccount,
    deleteOwnAccount
};