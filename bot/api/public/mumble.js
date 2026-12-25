'use strict';

const REFRESH_MS = 1500;
const current = document.getElementById('current');
const message = document.getElementById('message');
const list = document.getElementById('channels');
let shown = '';
let busy = false;
let actionError = '';
let loadError = '';

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // Names are untrusted.
    return node;
}

function showErrors() {
    message.textContent = actionError || loadError;
    message.hidden = !message.textContent;
    list.classList.toggle('stale', Boolean(loadError));
}

async function api(path, body) {
    const response = await fetch(`/api/v1/mumble${path}`, body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
}

function button(key, label, description, path, body) {
    const node = element('button', '', label);
    node.type = 'button';
    node.dataset.key = key;
    node.setAttribute('aria-label', description);
    node.disabled = busy;
    node.addEventListener('click', async () => {
        busy = true;
        actionError = '';
        for (const other of list.querySelectorAll('button')) other.disabled = true;
        try {
            await api(path, body);
        } catch (error) {
            actionError = error.message;
        }
        busy = false;
        shown = ''; // Redraw even if nothing changed, to enable the buttons.
        await refresh();
        list.querySelector(`[data-key="${key}"]`)?.focus();
    });
    return node;
}

function userRow(user) {
    const row = element('li', `row user${user.muted ? ' muted' : ''}`);
    row.append(element('span', '', user.name));
    if (user.self) {
        row.append(element('span', 'note', 'this bridge'));
        return row;
    }
    if (user.muted && !user.remembered) row.append(element('span', 'note', 'until they reconnect'));
    const label = user.muted ? 'Unmute' : 'Mute';
    row.append(button(`user-${user.session}`, label, `${label} ${user.name}`, '/mute',
        { session: user.session, muted: !user.muted }));
    return row;
}

function channelItem(channel, data) {
    const item = element('li');
    const here = channel.id === data.channelId;
    const row = element('div', `row channel${here ? ' here' : ''}`);
    row.append(element('span', '', channel.name));
    if (here) row.append(element('span', 'note', 'bridge is here'));
    else row.append(button(`channel-${channel.id}`, 'Join', `Move the bridge to ${channel.name}`, '/channel',
        { channelId: channel.id }));
    const children = element('ul');
    const byName = (a, b) => a.name.localeCompare(b.name);
    children.append(
        ...data.users.filter((user) => user.channelId === channel.id).sort(byName).map(userRow),
        ...data.channels.filter((child) => child.parentId === channel.id && child.id !== channel.id)
            .sort((a, b) => a.position - b.position || byName(a, b))
            .map((child) => channelItem(child, data)),
    );
    item.append(row, children);
    return item;
}

async function refresh() {
    try {
        const data = await api('');
        loadError = '';
        const text = JSON.stringify(data);
        if (!busy && text !== shown) {
            shown = text;
            const focused = document.activeElement?.dataset.key;
            const tree = element('ul');
            tree.append(...data.channels.filter((channel) => channel.parentId === null || channel.id === 0)
                .map((channel) => channelItem(channel, data)));
            list.replaceChildren(tree);
            if (focused) list.querySelector(`[data-key="${focused}"]`)?.focus();
            const channel = data.channels.find((entry) => entry.id === data.channelId);
            current.textContent = `Connected in ${channel ? channel.name : 'an unknown channel'}`;
        }
    } catch (error) {
        loadError = error instanceof TypeError ? 'The bridge is not reachable.' : error.message;
        current.textContent = 'Not connected';
        shown = '';
    }
    showErrors();
}

async function poll() {
    if (!document.hidden && !busy) await refresh();
    setTimeout(poll, REFRESH_MS);
}
poll();
