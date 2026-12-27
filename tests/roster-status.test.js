'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ClientQuery } = require('../bot/teamspeak/client-query');
const { parseTsLine, tsEscape } = require('../bot/teamspeak/protocol');
const { createRosterStatus, formatRosterStatus } = require('../bot/teamspeak/roster-status');

const OK = 'error id=0 msg=ok';

function setup({ permitted = false } = {}) {
    const server = { permitted, ignoreEdits: false, description: 'old', away: '0', awayMessage: '', failure: null };
    const writes = [];
    const logs = [];
    const errors = [];
    const connect = (clientId) => {
        const query = new ClientQuery();
        query.ownClientId = clientId;
        query.command = async (text) => {
            if (server.failure) throw new Error(server.failure);
            const fields = parseTsLine(text);
            if (text.startsWith('clientvariable ')) {
                assert.equal(fields.clid, query.ownClientId);
                return [`clid=${clientId} client_database_id=32 client_description=${tsEscape(server.description)}`
                    + ` client_away=${server.away} client_away_message=${tsEscape(server.awayMessage)}`, OK];
            }
            if (text.startsWith('clientdbedit ')) {
                assert.equal(fields.cldbid, '32');
                if (!server.permitted) throw new Error('error id=2568 msg=insufficient\\sclient\\spermissions');
                if (!server.ignoreEdits) server.description = fields.client_description;
                writes.push(['description', fields.client_description]);
                return [OK];
            }
            assert.ok(text.startsWith('clientupdate '));
            server.away = fields.client_away;
            server.awayMessage = fields.client_away_message ?? server.awayMessage;
            writes.push(['away', fields.client_away, fields.client_away_message]);
            return [OK];
        };
        return query;
    };
    const current = { query: connect('4'), users: [{ name: 'Mia' }, { name: 'Max' }] };
    const status = createRosterStatus({
        getTeamSpeak: () => current.query,
        getMumble: () => (current.users ? { roster: async () => ({ users: current.users }) } : undefined),
        log: { log: (line) => logs.push(line), error: (line) => errors.push(line) },
    });
    return { connect, current, errors, logs, server, status, writes };
}

test('the description follows the Mumble roster and is only sent when it changes', async () => {
    const { current, server, status, writes } = setup({ permitted: true });
    server.away = '1';
    server.awayMessage = 'Back later'; // set by an operator, not by the bridge
    await status.poll();
    await status.poll();
    current.users = null;
    await status.poll();
    assert.deepEqual(writes, [
        ['description', 'Mumble (2): Max, Mia'],
        ['description', 'Mumble: unavailable'],
    ]);
});

test('without permission the away message is used until the permission is granted', async () => {
    const { current, errors, logs, server, status, writes } = setup();
    await status.poll();
    await status.poll();
    assert.deepEqual(writes, [['away', '1', 'Mumble (2): Max, Mia']]);
    server.permitted = true;
    current.users = [];
    await status.poll();
    assert.equal(server.description, 'Mumble: nobody');
    assert.equal(server.away, '0');
    assert.equal(logs.length, 2);
    assert.deepEqual(errors, []);
});

test('an accepted edit without effect also falls back', async () => {
    const { server, status } = setup({ permitted: true });
    server.ignoreEdits = true;
    await status.poll();
    assert.equal(server.awayMessage, 'Mumble (2): Max, Mia');
});

test('the status is sent again after a TeamSpeak or ClientQuery reconnect', async () => {
    const { connect, current, status, writes } = setup();
    await status.poll();
    current.query = connect('5');
    await status.poll();
    current.query = null;
    await status.poll();
    current.query = connect(null); // own client not known yet
    await status.poll();
    assert.equal(writes.length, 2);
});

test('a connection failure is retried without fallback and logged once', async () => {
    const { errors, server, status, writes } = setup({ permitted: true });
    server.failure = 'ClientQuery command timed out: clientvariable';
    await status.poll();
    await status.poll();
    assert.deepEqual(writes, []);
    server.failure = null;
    await status.poll();
    assert.equal(errors.length, 1);
    assert.deepEqual(writes, [['description', 'Mumble (2): Max, Mia']]);
});

test('the text stays within the given limit', () => {
    assert.equal(formatRosterStatus([], 80), 'Mumble: nobody');
    const users = Array.from({ length: 30 }, (_, i) => ({ name: `Jürgen${i}` }));
    for (const limit of [80, 200]) {
        const text = formatRosterStatus(users, limit);
        assert.match(text, /^Mumble \(30\): Jürgen0, .* \+\d+$/);
        assert.ok(Buffer.byteLength(text) <= limit);
    }
    assert.ok(Buffer.byteLength(formatRosterStatus([{ name: 'ü'.repeat(100) }, { name: 'z' }], 80)) <= 80);
});
