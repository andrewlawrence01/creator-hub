import { randomBytes, timingSafeEqual } from 'node:crypto';

// Protect sensitive forms against cross-site request forgery.
function csrfProtection(req, res, next) {
    if (!req.session.csrfToken) {
        req.session.csrfToken = randomBytes(32).toString('hex');
    }

    // Make the token available to EJS views.
    res.locals.csrfToken = req.session.csrfToken;

    // Validate submitted tokens on POST requests.
    if (req.method === 'POST') {
        const submittedToken = req.body?._csrf;
        const sessionToken = req.session.csrfToken;

        if (
            typeof submittedToken !== 'string' ||
            typeof sessionToken !== 'string'
        ) {
            return res.status(403).render('error', {
                user: req.session.user || null,
                statusCode: 403,
                message: 'Your security token is missing or invalid. Please try again.'
            });
        }

        const submittedBuffer = Buffer.from(submittedToken);
        const sessionBuffer = Buffer.from(sessionToken);

        if (
            submittedBuffer.length !== sessionBuffer.length ||
            !timingSafeEqual(submittedBuffer, sessionBuffer)
        ) {
            return res.status(403).render('error', {
                user: req.session.user || null,
                statusCode: 403,
                message: 'Your security token is invalid. Please refresh the page and try again.'
            });
        }
    }

    next();
}

export default csrfProtection;