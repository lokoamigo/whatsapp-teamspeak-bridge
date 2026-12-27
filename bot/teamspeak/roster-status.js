'use strict';

// Shows the people in the bridge's Mumble channel on its TeamSpeak client
// (combined mode). The client description is preferred but needs a server
// permission; without it the away message, shown next to the name, is used.

const { startSerialInterval } = require('../util');
const { normalize, truncateBytes } = require('../chat-relay');

const POLL_MS = 5000;
// TeamSpeak's own limits.
const DESCRIPTION_BYTES = 200;
const AWAY_BYTES = 80;
const PREFIX = 'Mumble';

function formatRosterStatus(users, maxBytes) {
    if (!users.length) return `${PREFIX}: nobody`;
    const names = users.map((user) => normalize(user.name) || 'unknown')
        .sort((left, right) => left.localeCompare(right));
    const prefix = `${PREFIX} (${names.length}): `;
    for (let shown = names.length; shown > 0; shown -= 1) {
        const rest = names.length - shown;
        const text = `${prefix}${names.slice(0, shown).join(', ')}${rest ? ` +${rest}` : ''}`;
        if (Buffer.byteLength(text) <= maxBytes) return text;
    }
    return truncateBytes(`${prefix}${names[0]}`, maxBytes);
}

function createRosterStatus({ getTeamSpeak, getMumble, log = console, pollMs = POLL_MS }) {
    // TeamSpeak forgets the away message on reconnect, which assigns a new client ID.
    let published = {};
    let place = null;
    let failed = false;

    async function describe() {
        try {
            const { users } = await getMumble().roster();
            return {
                description: formatRosterStatus(users, DESCRIPTION_BYTES),
                away: formatRosterStatus(users, AWAY_BYTES),
            };
        } catch (_) {
            return { description: `${PREFIX}: unavailable`, away: `${PREFIX}: unavailable` };
        }
    }

    // Tried on every change, so a permission granted later is picked up.
    async function publish(query, text) {
        try {
            await query.setOwnDescription(text.description);
        } catch (error) {
            // Fall back only if TeamSpeak refused, not on timeouts or disconnects.
            if (!/^error id=/m.test(error.message)) throw error;
            await query.setAwayMessage(text.away);
            return 'away message';
        }
        // Also covers a fallback left behind by an earlier bot process.
        const own = await query.getOwnVariables('client_away', 'client_away_message');
        if (own.client_away === '1' && own.client_away_message?.startsWith(PREFIX)) await query.clearAway();
        return 'description';
    }

    async function poll() {
        const query = getTeamSpeak();
        const clientId = query?.ownClientId;
        if (!clientId) return;
        const text = await describe();
        if (published.query === query && published.clientId === clientId && published.text === text.description) return;
        try {
            const used = await publish(query, text);
            if (used !== place) log.log(`TeamSpeak roster status is shown in the ${used}.`);
            place = used;
            published = { query, clientId, text: text.description };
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
