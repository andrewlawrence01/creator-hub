import test from 'node:test';
import assert from 'node:assert/strict';
import csrfProtection from '../middleware/csrfProtection.js';

function createResponse() {
    const response = {
        locals: {},
        statusCode: 200,
        renderedView: null,
        renderedData: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        render(view, data) {
            this.renderedView = view;
            this.renderedData = data;
            return this;
        }
    };
    return response;
}

function runMiddleware(req) {
    const res = createResponse();
    let nextCalled = false;
    csrfProtection(req, res, () => {
        nextCalled = true;
    });
    return { req, res, nextCalled };
}

test('rejects a POST request with no CSRF token', () => {
    const { req, res, nextCalled } = runMiddleware({
        method: 'POST',
        body: {},
        session: {}
    });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.renderedView, 'error');
    assert.equal(typeof req.session.csrfToken, 'string');
    assert.equal(res.locals.csrfToken, req.session.csrfToken);
});

test('rejects a POST request with an invalid CSRF token', () => {
    const { res, nextCalled } = runMiddleware({
        method: 'POST',
        body: { _csrf: 'not-the-token' },
        session: { csrfToken: 'a'.repeat(64) }
    });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.renderedView, 'error');
});

test('allows a POST request with a matching CSRF token', () => {
    const token = 'b'.repeat(64);
    const { res, nextCalled } = runMiddleware({
        method: 'POST',
        body: { _csrf: token },
        session: { csrfToken: token }
    });

    assert.equal(nextCalled, true);
    assert.equal(res.statusCode, 200);
    assert.equal(res.locals.csrfToken, token);
});

test('creates and exposes a CSRF token on a GET request', () => {
    const { req, res, nextCalled } = runMiddleware({
        method: 'GET',
        body: {},
        session: {}
    });

    assert.equal(nextCalled, true);
    assert.equal(typeof req.session.csrfToken, 'string');
    assert.equal(req.session.csrfToken.length, 64);
    assert.equal(res.locals.csrfToken, req.session.csrfToken);
});