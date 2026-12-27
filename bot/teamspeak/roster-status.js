'use strict';

// Keeps the bridge client's TeamSpeak away message set to the people in the
// bridge's Mumble channel (combined mode). TeamSpeak shows it next to the
// client name, and unlike the client description it needs no server permission.

const { startSerialInterval } = require('../util');
const { normalize, truncateBytes } = require('../chat-relay');

const POLL_MS = 5000;
const MAX_BYTES = 80; // TeamSpeak's away message limit

function formatRosterStatus(users) {
    if (!users.length) return 'Mumble: nobody';
    const names = users.map((user) => normalize(user.name) || 'unknown')
        .sort((left, right) => left.localeCompare(right));
    const prefix = `Mumble (${names.length}): `;
    for (let shown = names.length; shown > 0; shown -= 1) {
        const rest = names.length - shown;
        const text = `${prefix}${names.slice(0, shown).join(', ')}${rest ? ` +${rest}` : ''}`;
        if (Buffer.byteLength(text) <= MAX_BYTES) return text;
    }
    return truncateBytes(`${prefix}${names[0]}`, MAX_BYTES);
}

function createRosterStatus({ getTeamSpeak, getMumble, log = console, pollMs = POLL_MS }) {
    // TeamSpeak forgets the message on reconnect, which assigns a new client ID.
    let published = {};
    let failed = false;

    async function describe() {
        try {
            return formatRosterStatus((await getMumble().roster()).users);
        } catch (_) {
            return 'Mumble: unavailable';
        }
    }

    async function poll() {
        const query = getTeamSpeak();
        const clientId = query?.ownClientId;
        if (!clientId) return;
        const text = await describe();
        if (published.query === query && published.clientId === clientId && published.text === text) return;
        try {
            await query.setAwayMessage(text);
            published = { query, clientId, text };
            failed = false;
        } catch (error) {
            if (!failed) log.error(`Could not update the TeamSpeak roster status: ${error.message}`);
            failed = true;
        }
    }

    function start() {
        return startSerialInterval(poll, pollMs, (error) => {
            log.error(`TeamSpeak roster status failed: ${error.message}`);
        });
    }

    return { poll, start };
}

module.exports = { createRosterStatus, formatRosterStatus };
