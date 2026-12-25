'use strict';

const assert = require('assert');
const http = require('http');
const test = require('node:test');
const { once } = require('events');

process.env.BRIDGE_API_HOST = '127.0.0.1';
const { createApiServer } = require('../bot/api/server');
const state = require('../bot/state');

const overview = { channelId: 1, channels: [{ id: 0, parentId: null, position: 0, name: 'Root' }], users: [] };

function send(port, method, path, { headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
        const request = http.request({ host: '127.0.0.1', port, method, path, headers }, (response) => {
            let text = '';
            response.on('data', (chunk) => { text += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text }));
        });
        request.on('error', reject);
        request.end(body);
    });
}

test('mumble control page and API', async (t) => {
    const { listen } = http.Server.prototype;
    // Use a free port instead of the configured one.
    t.mock.method(http.Server.prototype, 'listen', function (_port, host, callback) {
        return listen.call(this, 0, host, callback);
    });
    t.mock.method(console, 'log', () => {});
    const server = createApiServer({});
    await once(server, 'listening');
    const { port } = server.address();
    const calls = [];
    const control = {
        overview: async () => overview,
        moveToChannel: async (channel) => { calls.push(['move', channel.id]); return null; },
        setUserMuted: async (...args) => { calls.push(['mute', ...args]); return null; },
    };
    state.voiceChannels.mumble = control;
    t.after(() => { delete state.voiceChannels.mumble; server.close(); });
    const json = { 'Content-Type': 'application/json' };
    const post = (path, body, headers = json) =>
        send(port, 'POST', `/api/v1/mumble${path}`, { headers, body: JSON.stringify(body) });

    await t.test('serves the page with a strict policy', async () => {
        for (const [path, type] of [['/mumble', 'text/html'], ['/mumble.js', 'text/javascript'], ['/mumble.css', 'text/css']]) {
            const response = await send(port, 'GET', path);
            assert.strictEqual(response.status, 200);
            assert.ok(response.headers['content-type'].startsWith(type));
            assert.match(response.headers['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/);
        }
    });

    await t.test('reads the overview, moves the bridge and mutes users', async () => {
        assert.deepStrictEqual(JSON.parse((await send(port, 'GET', '/api/v1/mumble')).text), overview);
        assert.strictEqual((await post('/channel', { channelId: 0 })).status, 200);
        const origin = { ...json, Origin: `http://127.0.0.1:${port}` };
        assert.strictEqual((await post('/mute', { session: 7, muted: true }, origin)).status, 200);
        assert.deepStrictEqual(calls.splice(0), [['move', 0], ['mute', 7, true]]);
    });

    await t.test('refuses cross-site, rebound and malformed requests', async () => {
        const mute = { session: 7, muted: true };
        for (const [status, headers] of [
            [403, { ...json, Origin: 'https://evil.example' }],
            [403, { ...json, Origin: 'null' }],
            [403, { ...json, Host: `evil.example:${port}` }],
            [415, { 'Content-Type': 'text/plain' }],
        ]) assert.strictEqual((await post('/mute', mute, headers)).status, status);
        assert.strictEqual((await send(port, 'GET', '/api/v1/mumble', { headers: { Host: 'evil.example' } })).status, 403);
        assert.strictEqual((await post('/mute', { session: '7', muted: true })).status, 400);
        assert.strictEqual((await post('/mute', { session: 7 })).status, 400);
        assert.strictEqual((await post('/channel', {})).status, 400);
        assert.strictEqual((await post('/channel', null)).status, 400);
        assert.strictEqual((await post('/channel', { channelId: 1, pad: 'x'.repeat(5000) })).status, 413);
        assert.deepStrictEqual(calls, []);
    });

    await t.test('reports Mumble errors and unsupported clients', async () => {
        control.moveToChannel = async () => { throw new Error('Mumble refused joining the channel'); };
        const refused = await post('/channel', { channelId: 3 });
        assert.strictEqual(refused.status, 502);
        assert.match(JSON.parse(refused.text).error, /refused joining/);
        state.voiceChannels.mumble = { listSwitchableChannels() {} };
        assert.strictEqual((await send(port, 'GET', '/api/v1/mumble')).status, 409);
    });
});
