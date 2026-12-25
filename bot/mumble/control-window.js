'use strict';

// Opens the Mumble control page next to WhatsApp Web on the noVNC desktop, as
// a second window of the bot-owned Chromium. A window rather than a tab, so
// WhatsApp stays visible.

const { once } = require('events');

const WIDTH = 510; // Chromium windows cannot be narrower than about 500 px.
const MIN_WHATSAPP_WIDTH = 800;

async function openControlWindow({ whatsappPage, server, port }) {
    if (!server.listening) await once(server, 'listening');
    const browser = whatsappPage.browser();
    const page = await browser.newPage({ type: 'window', background: true });
    try {
        await page.goto(`http://127.0.0.1:${port}/mumble`);
        // The desktop without the taskbar.
        const area = await page.evaluate(() => ({
            left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight,
        }));
        // On a small desktop WhatsApp keeps the whole screen and the control
        // window waits behind it, reachable through the taskbar.
        if (area.width - WIDTH >= MIN_WHATSAPP_WIDTH) {
            const split = area.width - WIDTH;
            await place(browser, await page.windowId(), { ...area, left: area.left + split, width: WIDTH });
            await place(browser, await whatsappPage.windowId(), { ...area, width: split });
        }
    } catch (error) {
        await page.close().catch(() => {});
        throw error;
    } finally {
        await whatsappPage.bringToFront();
    }
    return page;
}

async function place(browser, windowId, bounds) {
    // A maximized window has to be restored before it accepts new bounds.
    await browser.setWindowBounds(windowId, { windowState: 'normal' });
    await browser.setWindowBounds(windowId, bounds);
}

module.exports = { openControlWindow };
