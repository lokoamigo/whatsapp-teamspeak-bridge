'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const { createRosterComment, formatRosterComment } = require('../bot/mumble/roster-comment');

function setup() {
    const comments = [];
    const errors = [];
    const teamSpeak = {
        users: [{ name: 'Bob' }, { name: 'Alice' }],
        listChannelRoster: async () => ({ channel: '8', users: teamSpeak.users }),
        listChannels: async () => [{ id: '8', name: 'Lobby' }],
    };
    const current = { teamSpeak };
    const mumble = Object.assign(new EventEmitter(), {
        connected: true,
        setComment: async (text) => { comments.push(text); },
    });
    const comment = createRosterComment({
        getTeamSpeak: () => current.teamSpeak, log: { error: (line) => errors.push(line) },
    });
    return { comment, comments, current, errors, mumble, teamSpeak };
}

test('the comment follows the TeamSpeak roster and is only sent when it changes', async () => {
    const { comment, comments, current, mumble, teamSpeak } = setup();
    await comment.poll(mumble);
    await comment.poll(mumble);
    teamSpeak.users = [];
    await comment.poll(mumble);
    current.teamSpeak = null; // ClientQuery disconnected
    await comment.poll(mumble);
    assert.deepEqual(comments, [
        'In the TeamSpeak channel "Lobby" (2):\nAlice\nBob',
        'Nobody is in the TeamSpeak channel "Lobby" right now.',
        'TeamSpeak is currently unavailable.',
    ]);
});

test('the comment is sent again after a Mumble reconnect, even one during an update', async (t) => {
    const { comment, comments, mumble } = setup();
    t.after(() => clearInterval(timer));
    const timer = comment.start(mumble);
    await comment.poll(mumble);
    mumble.connected = false;
    await comment.poll(mumble);
    assert.equal(comments.length, 1);
    mumble.connected = true;
    mumble.emit('connected');
    mumble.setComment = async (text) => { comments.push(text); mumble.emit('connected'); };
    await comment.poll(mumble);
    await comment.poll(mumble);
    assert.equal(comments.length, 3);
});

test('a failing update is retried but logged once', async () => {
    const { comment, comments, errors, mumble } = setup();
    const { setComment } = mumble;
    mumble.setComment = async () => { throw new Error('down'); };
    await comment.poll(mumble);
    await comment.poll(mumble);
    mumble.setComment = setComment;
    await comment.poll(mumble);
    assert.equal(errors.length, 1);
    assert.equal(comments.length, 1);
});

test('long rosters are shortened and names stay on one line', () => {
    const users = Array.from({ length: 30 }, () => ({ name: 'A\nB' }));
    const lines = formatRosterComment('', users).split('\n');
    assert.equal(lines[0], 'In the TeamSpeak channel (30):');
    assert.equal(lines[1], 'A B');
    assert.equal(lines.length, 27);
    assert.equal(lines.at(-1), 'and 5 more');
});
