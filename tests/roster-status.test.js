'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ClientQuery } = require('../bot/teamspeak/client-query');
const { createRosterStatus, formatRosterStatus } = require('../bot/teamspeak/roster-status');

function setup() {
    const commands = [];
    const errors = [];
    const connect = (clientId) => {
        const query = new ClientQuery();
        query.ownClientId = clientId;
        query.command = async (text) => { commands.push(text); return ['error id=0 msg=ok']; };
        return query;
    };
    const current = {
        query: connect('4'),
        mumble: { roster: async () => ({ users: [{ name: 'Mia' }, { name: 'Max' }] }) },
    };
    const status = createRosterStatus({
        getTeamSpeak: () => current.query, getMumble: () => current.mumble,
        log: { error: (line) => errors.push(line) },
    });
    return { commands, connect, current, errors, status };
}

test('the away message follows the Mumble roster and is only sent when it changes', async () => {
    const { commands, current, status } = setup();
    await status.poll();
    await status.poll();
    current.mumble = undefined;
    await status.poll();
    assert.deepEqual(commands, [
        'clientupdate client_away=1 client_away_message=Mumble\\s(2):\\sMax,\\sMia',
        'clientupdate client_away=1 client_away_message=Mumble:\\sunavailable',
    ]);
});

test('the away message is sent again after a TeamSpeak or ClientQuery reconnect', async () => {
    const { commands, connect, current, status } = setup();
    await status.poll();
    current.query.ownClientId = '5';
    await status.poll();
    current.query = null;
    await status.poll();
    current.query = connect(null); // own client not known yet
    await status.poll();
    assert.equal(commands.length, 2);
    current.query.ownClientId = '5';
    await status.poll();
    assert.equal(commands.length, 3);
});

test('a failing update is retried but logged once', async () => {
    const { commands, current, errors, status } = setup();
    const { command } = current.query;
    current.query.command = async () => { throw new Error('not connected'); };
    await status.poll();
    await status.poll();
    current.query.command = command;
    await status.poll();
    assert.equal(errors.length, 1);
    assert.equal(commands.length, 1);
});

test('the text stays within the TeamSpeak limit', () => {
    assert.equal(formatRosterStatus([]), 'Mumble: nobody');
    const users = Array.from({ length: 30 }, (_, i) => ({ name: `Jürgen${i}` }));
    const text = formatRosterStatus(users);
    assert.match(text, /^Mumble \(30\): Jürgen0, .* \+\d+$/);
    assert.ok(Buffer.byteLength(text) <= 80);
    assert.ok(Buffer.byteLength(formatRosterStatus([{ name: 'ü'.repeat(100) }, { name: 'z' }])) <= 80);
});
