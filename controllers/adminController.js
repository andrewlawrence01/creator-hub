import pool from '../database/db.js';
import accountModel from '../models/accountModel.js';

// Display all registered users.
async function showUsers(req, res) {
    try {
        const result = await pool.query(
            `SELECT
                user_id,
                first_name,
                last_name,
                email,
                global_role,
                created_at
             FROM users
             ORDER BY created_at DESC`
        );

        return res.render('admin/users', {
            user: req.session.user,
            users: result.rows,
            deleted: req.query.deleted === 'true'
        });
    } catch (error) {
        console.error('Admin user list error:', error.message);

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load the user management page.'
        });
    }
}

// Display the deletion page for a selected user.
async function showDeleteUser(req, res) {
    const targetUserId = Number(req.params.userId);

    if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
        return res.status(400).render('error', {
            user: req.session.user,
            statusCode: 400,
            message: 'Invalid user account.'
        });
    }

    if (targetUserId === Number(req.session.user.user_id)) {
        return res.status(400).render('error', {
            user: req.session.user,
            statusCode: 400,
            message: 'Use your own account settings to delete your account.'
        });
    }

    try {
        const result = await pool.query(
            `SELECT user_id, first_name, last_name, email, global_role
             FROM users
             WHERE user_id = $1`,
            [targetUserId]
        );

        if (result.rowCount === 0) {
            return res.status(404).render('error', {
                user: req.session.user,
                statusCode: 404,
                message: 'The requested user account could not be found.'
            });
        }

        const targetUser = result.rows[0];
        const deletionOptions =
            await accountModel.getDeletionOptions(targetUserId);

        return res.render('admin/delete-user', {
            user: req.session.user,
            targetUser,
            personalWorkspaces: deletionOptions.personalWorkspaces,
            sharedWorkspaces: deletionOptions.sharedWorkspaces,
            errors: [],
            formData: {}
        });
    } catch (error) {
        console.error('Admin deletion page error:', error.message);

        return res.status(500).render('error', {
            user: req.session.user,
            statusCode: 500,
            message: 'Unable to load the account deletion page.'
        });
    }
}

// Process an administrator's deletion of another user's account.
async function deleteUser(req, res) {
    const targetUserId = Number(req.params.userId);

    if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
        return res.status(400).render('error', {
            user: req.session.user,
            statusCode: 400,
            message: 'Invalid user account.'
        });
    }

    if (targetUserId === Number(req.session.user.user_id)) {
        return res.status(400).render('error', {
            user: req.session.user,
            statusCode: 400,
            message: 'You cannot delete your own account from the admin interface.'
        });
    }

    try {
        const replacementsByWorkspace =
            parseWorkspaceReplacements(req.body);

        await accountModel.deleteAccount({
            userId: targetUserId,
            replacementsByWorkspace
        });

        return res.redirect('/admin/users?deleted=true');
    } catch (error) {
        console.error('Admin account deletion error:', error.message);

        try {
            const result = await pool.query(
                `SELECT user_id, first_name, last_name, email, global_role
                 FROM users
                 WHERE user_id = $1`,
                [targetUserId]
            );

            if (result.rowCount === 0) {
                return res.status(404).render('error', {
                    user: req.session.user,
                    statusCode: 404,
                    message: 'The requested user account could not be found.'
                });
            }

            const deletionOptions =
                await accountModel.getDeletionOptions(targetUserId);

            return res.status(400).render('admin/delete-user', {
                user: req.session.user,
                targetUser: result.rows[0],
                personalWorkspaces: deletionOptions.personalWorkspaces,
                sharedWorkspaces: deletionOptions.sharedWorkspaces,
                errors: [{ msg: error.message }],
                formData: req.body
            });
        } catch (reloadError) {
            console.error(
                'Admin deletion page reload error:',
                reloadError.message
            );

            return res.status(500).render('error', {
                user: req.session.user,
                statusCode: 500,
                message: 'Unable to process the account deletion request.'
            });
        }
    }
}

// Parse teammate selections from the submitted form.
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

export default {
    showUsers,
    showDeleteUser,
    deleteUser
};