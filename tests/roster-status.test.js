'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ClientQuery } = require('../bot/teamspeak/client-query');
const { parseTsLine, tsEscape } = require('../bot/teamspeak/protocol');
const { createRosterStatus, formatRosterStatus } = require('../bot/teamspeak/roster-status');

const OK = 'error id=0 msg=ok';

function setup({ permitted = true } = {}) {
    const server = { permitted, ignoreEdits: false, description: 'old', failure: null };
    const attempts = [];
    const errors = [];
    const connect = (clientId) => {
        const query = new ClientQuery();
        query.ownClientId = clientId;
        query.command = async (text) => {
            if (server.failure) throw new Error(server.failure);
            const fields = parseTsLine(text);
            if (text.startsWith('clientvariable ')) {
                assert.equal(fields.clid, query.ownClientId);
                return [`clid=${clientId} client_database_id=32 client_description=${tsEscape(server.description)}`, OK];
            }
            // Anything else, above all setting the client away, must never be sent.
            assert.ok(text.startsWith('clientdbedit '), text);
            assert.equal(fields.cldbid, '32');
            attempts.push(fields.client_description);
            if (!server.permitted) throw new Error('error id=2568 msg=insufficient\\sclient\\spermissions');
            if (!server.ignoreEdits) server.description = fields.client_description;
            return [OK];
        };
        return query;
    };
    const current = { query: connect('4'), users: [{ name: 'Mia' }, { name: 'Max' }] };
    const status = createRosterStatus({
        getTeamSpeak: () => current.query,
        getMumble: () => (current.users ? { roster: async () => ({ users: current.users }) } : undefined),
        log: { error: (line) => errors.push(line) },
    });
    return { attempts, connect, current, errors, server, status };
}

test('the description follows the Mumble roster and is only sent when it changes', async () => {
    const { attempts, current, server, status } = setup();
    await status.poll();
    await status.poll();
    current.users = null;
    await status.poll();
    assert.deepEqual(attempts, ['Mumble (2): Max, Mia', 'Mumble: unavailable']);
    assert.equal(server.description, 'Mumble: unavailable');
});

test('a missing permission is logged once and retried when the roster changes', async () => {
    const { attempts, current, errors, server, status } = setup({ permitted: false });
    await status.poll();
    await status.poll();
    assert.equal(attempts.length, 1);
    current.users = [{ name: 'Mia' }];
    await status.poll();
    assert.equal(errors.length, 1);
    assert.match(errors[0], /b_client_modify_own_description/);
    server.permitted = true;
    current.users = [];
    await status.poll();
    assert.equal(server.description, 'Mumble: nobody');
});

test('an accepted edit without effect is reported', async () => {
    const { errors, server, status } = setup();
    server.ignoreEdits = true;
    await status.poll();
    assert.match(errors[0], /description did not change/);
});

test('the description is sent again after a TeamSpeak or ClientQuery reconnect', async () => {
    const { attempts, connect, current, status } = setup();
    await status.poll();
    current.query = connect('5');
    await status.poll();
    current.query = null;
    await status.poll();
    current.query = connect(null); // own client not known yet
    await status.poll();
    assert.equal(attempts.length, 2);
});

test('a connection failure is retried on the next poll and logged once', async () => {
    const { attempts, errors, server, status } = setup();
    server.failure = 'ClientQuery command timed out: clientvariable';
    await status.poll();
    await status.poll();
    server.failure = null;
    await status.poll();
    assert.equal(errors.length, 1);
    assert.deepEqual(attempts, ['Mumble (2): Max, Mia']);
});

test('the text stays within the TeamSpeak limit', () => {
    assert.equal(formatRosterStatus([]), 'Mumble: nobody');
    const text = formatRosterStatus(Array.from({ length: 30 }, (_, i) => ({ name: `Jürgen${i}` })));
    assert.match(text, /^Mumble \(30\): Jürgen0, .* \+\d+$/);
    assert.ok(Buffer.byteLength(text) <= 200);
    assert.ok(Buffer.byteLength(formatRosterStatus([{ name: 'ü'.repeat(200) }, { name: 'z' }])) <= 200);
});
