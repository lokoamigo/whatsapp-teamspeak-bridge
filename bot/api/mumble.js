'use strict';

// Mumble control page (`/mumble`) and its JSON routes. Unlike the rest of the
// API these change state, so they are guarded against other websites open in
// the operator's browser (cross-site requests and DNS rebinding).

const fs = require('fs');
const path = require('path');
const state = require('../state');

const MAX_BODY = 4096;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const PAGE_HEADERS = {
    'Content-Security-Policy':
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
};

class ApiError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

function requireLocalRequest(request) {
    let host;
    try {
        host = new URL(`http://${request.headers.host}`);
    } catch (_) {
        throw new ApiError(403, 'Invalid Host header.');
    }
    if (!LOCAL_HOSTS.has(host.hostname)) {
        throw new ApiError(403, 'Open this page through localhost, e.g. with an SSH tunnel.');
    }
    const { origin } = request.headers;
    if (origin !== undefined && origin !== `http://${request.headers.host}`) {
        throw new ApiError(403, 'Cross-origin requests are not allowed.');
    }
}

async function readJson(request) {
    // Browsers cannot send this type cross-site without a CORS preflight.
    if (!/^application\/json\s*(;|$)/i.test(request.headers['content-type'] || '')) {
        throw new ApiError(415, 'Expected application/json.');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY) throw new ApiError(413, 'Request is too large.');
        chunks.push(chunk);
    }
    try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (body && typeof body === 'object') return body;
    } catch (_) { /* reported below */ }
    throw new ApiError(400, 'Invalid JSON.');
}

function requireId(value, name) {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
        throw new ApiError(400, `Invalid ${name}.`);
    }
    return value;
}

function requireControl() {
    const control = state.voiceChannels.mumble;
    if (!control || !control.overview) {
        throw new ApiError(
            409,
            'This page needs the native Mumble client (BRIDGE_MUMBLE_CLIENT=native or the teamspeak-mumble backend).',
        );
    }
    return control;
}

async function callControl(run) {
    const control = requireControl();
    try {
        return (await run(control)) ?? { ok: true };
    } catch (error) {
        throw new ApiError(502, error.message);
    }
}

function asset(file, contentType) {
    const content = fs.readFileSync(path.join(__dirname, 'public', file));
    return async () => ({
        statusCode: 200,
        content,
        headers: { ...PAGE_HEADERS, 'Content-Type': `${contentType}; charset=utf-8` },
    });
}

function json(run) {
    return async (request) => {
        requireLocalRequest(request);
        return { statusCode: 200, body: await run(request) };
    };
}

const mumbleRoutes = [
    ['GET /mumble', asset('mumble.html', 'text/html')],
    ['GET /mumble.js', asset('mumble.js', 'text/javascript')],
    ['GET /mumble.css', asset('mumble.css', 'text/css')],
    ['GET /api/v1/mumble', json(() => callControl((control) => control.overview()))],
    [
        'POST /api/v1/mumble/channel',
        json(async (request) => {
            const id = requireId((await readJson(request)).channelId, 'channelId');
            return callControl((control) => control.moveToChannel({ id }));
        }),
    ],
    [
        'POST /api/v1/mumble/mute',
        json(async (request) => {
            const body = await readJson(request);
            const session = requireId(body.session, 'session');
            if (typeof body.muted !== 'boolean') throw new ApiError(400, 'Invalid muted.');
            return callControl((control) => control.setUserMuted(session, body.muted));
        }),
    ],
];

module.exports = { ApiError, mumbleRoutes };
