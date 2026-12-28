'use strict';

// Keeps the bridge user's Mumble comment set to the people in the bridge's
// TeamSpeak channel (combined mode), so Mumble users can look it up any time.

const { startSerialInterval } = require('../util');
const { normalize } = require('../chat-relay');

const POLL_MS = 5000;
// Keeps the comment below Mumble's default 5000-character text limit.
const MAX_NAMES = 25;

function formatRosterComment(channelName, users) {
    const name = normalize(channelName);
    const room = name ? `TeamSpeak channel "${name}"` : 'TeamSpeak channel';
    if (!users.length) return `Nobody is in the ${room} right now.`;
    const names = users.map((user) => normalize(user.name) || 'unknown')
        .sort((left, right) => left.localeCompare(right));
    const lines = names.slice(0, MAX_NAMES);
    if (names.length > MAX_NAMES) lines.push(`and ${names.length - MAX_NAMES} more`);
    return [`In the ${room} (${names.length}):`, ...lines].join('\n');
}

function createRosterComment({ getTeamSpeak, log = console, pollMs = POLL_MS }) {
    let published = null;
    let failed = false;
    let room = { id: null, name: '' };

    async function describe() {
        try {
            const teamSpeak = getTeamSpeak();
            const { channel, users } = await teamSpeak.listChannelRoster();
            if (room.id !== channel) {
                const channels = await teamSpeak.listChannels();
                room = { id: channel, name: channels.find((entry) => entry.id === channel)?.name };
            }
            return formatRosterComment(room.name, users);
        } catch (_) {
            // Better than leaving an outdated list visible.
            return 'TeamSpeak is currently unavailable.';
        }
    }

    async function poll(mumble) {
        if (!mumble.connected) return;
        const text = await describe();
        if (text === published) return;
        // Set before sending: a reconnect meanwhile resets it and must win.
        published = text;
        try {
            await mumble.setComment(text);
            failed = false;
        } catch (error) {
            published = null;
            if (!failed) log.error(`Could not update the Mumble roster comment: ${error.message}`);
            failed = true;
        }
    }

    function start(mumble) {
        // The server may have forgotten the comment after any reconnect.
        const reset = () => { published = null; };
        mumble.on('connected', reset);
        mumble.on('attached', reset);
        return startSerialInterval(() => poll(mumble), pollMs, (error) => {
            log.error(`Mumble roster comment failed: ${error.message}`);
        });
    }

    return { poll, start };
}

module.exports = { createRosterComment, formatRosterComment };
