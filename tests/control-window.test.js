'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const test = require('node:test');
const { openControlWindow } = require('../bot/mumble/control-window');

function fixture({ width = 1440, goto = async () => {} } = {}) {
    const calls = [];
    const page = {
        goto: async (url) => { calls.push(['goto', url]); await goto(); },
        evaluate: async () => ({ left: 0, top: 0, width, height: 864 }),
        windowId: async () => 'control',
        close: async () => { calls.push(['close']); },
    };
    const browser = {
        setWindowBounds: async (id, bounds) => { calls.push([id, bounds]); },
        newPage: async (options) => { calls.push(['new', options]); return page; },
    };
    const whatsappPage = { browser: () => browser, windowId: async () => 'whatsapp', bringToFront: async () => { calls.push(['front']); } };
    return { calls, whatsappPage };
}

test('the control page opens beside WhatsApp once the API is listening', async () => {
    const { calls, whatsappPage } = fixture();
    const server = Object.assign(new EventEmitter(), { listening: false });
    const opened = openControlWindow({ whatsappPage, server, port: 8123 });
    await new Promise(setImmediate);
    assert.deepStrictEqual(calls, []);
    server.emit('listening');
    await opened;
    assert.deepStrictEqual(calls, [
        ['new', { type: 'window', background: true }],
        ['goto', 'http://127.0.0.1:8123/mumble'],
        ['control', { windowState: 'normal' }],
        ['control', { left: 930, top: 0, width: 510, height: 864 }],
        ['whatsapp', { windowState: 'normal' }],
        ['whatsapp', { left: 0, top: 0, width: 930, height: 864 }],
        ['front'],
    ]);
});

test('small desktops and failed page loads leave the WhatsApp window untouched', async () => {
    const small = fixture({ width: 1024 });
    await openControlWindow({ whatsappPage: small.whatsappPage, server: { listening: true }, port: 1 });
    assert.deepStrictEqual(small.calls.map(([name]) => name), ['new', 'goto', 'front']);
    const failed = fixture({ goto: async () => { throw new Error('refused'); } });
    await assert.rejects(openControlWindow({ whatsappPage: failed.whatsappPage, server: { listening: true }, port: 1 }), /refused/);
    assert.deepStrictEqual(failed.calls.map(([name]) => name), ['new', 'goto', 'close', 'front']);
});
