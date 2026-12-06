function requireAdmin(req, res, next) {
    // Require the user to be signed in.
    if (!req.session || !req.session.user) {
        return res.redirect('/auth/login');
    }

    // Only administrators may continue.
    if (req.session.user.global_role !== 'admin') {
        return res.status(403).render('error', {
            user: req.session.user,
            statusCode: 403,
            message: 'You do not have permission to access this page.'
        });
    }

    next();
}

export default requireAdmin;