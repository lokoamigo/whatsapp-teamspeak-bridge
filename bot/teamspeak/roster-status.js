'use strict';

// Shows the people in the bridge's Mumble channel in its TeamSpeak client
// description (combined mode), which needs a server permission. Do not use the
// away message instead: setting a client away mutes its microphone.

const { startSerialInterval } = require('../util');
const { normalize, truncateBytes } = require('../chat-relay');

const POLL_MS = 5000;
const MAX_BYTES = 200; // TeamSpeak's description limit
const PREFIX = 'Mumble';

function formatRosterStatus(users) {
    if (!users.length) return `${PREFIX}: nobody`;
    const names = users.map((user) => normalize(user.name) || 'unknown')
        .sort((left, right) => left.localeCompare(right));
    const prefix = `${PREFIX} (${names.length}): `;
    for (let shown = names.length; shown > 0; shown -= 1) {
        const rest = names.length - shown;
        const text = `${prefix}${names.slice(0, shown).join(', ')}${rest ? ` +${rest}` : ''}`;
        if (Buffer.byteLength(text) <= MAX_BYTES) return text;
    }
    return truncateBytes(`${prefix}${names[0]}`, MAX_BYTES);
}

function createRosterStatus({ getTeamSpeak, getMumble, log = console, pollMs = POLL_MS }) {
    let published = {};
    let failed = false;

    async function describe() {
        try {
            return formatRosterStatus((await getMumble().roster()).users);
        } catch (_) {
            return `${PREFIX}: unavailable`;
        }
    }

    async function poll() {
        const query = getTeamSpeak();
        const clientId = query?.ownClientId;
        if (!clientId) return;
        const text = await describe();
        if (published.query === query && published.clientId === clientId && published.text === text) return;
        const attempt = { query, clientId, text };
        try {
            await query.setOwnDescription(text);
            published = attempt;
            failed = false;
        } catch (error) {
            // A refusal is retried on the next change, so a permission granted
            // later is picked up. Timeouts and disconnects are retried at once.
            const refused = /^error id=/m.test(error.message);
            if (refused) published = attempt;
            if (!failed) {
                log.error(`Could not update the TeamSpeak roster description: ${error.message}`
                    + (refused ? ' (the bridge needs b_client_modify_own_description or b_client_modify_description)' : ''));
            }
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
