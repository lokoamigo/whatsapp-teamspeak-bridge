# Changelog

All notable changes to this project will be documented in this file.

The project follows [Semantic Versioning](https://semver.org/). Versions remain
under `0.y.z` while the public behavior and configuration may change without
backward compatibility guarantees.

## [Unreleased]

### Added

- Combined mode shows who is in the bridge's TeamSpeak channel in the bridge
  user's Mumble comment. Disable with `BRIDGE_MUMBLE_ROSTER_COMMENT=false`. Needs
  a rebuilt native Mumble helper (new `set_comment` operation).
- Combined mode shows who is in the bridge's Mumble channel in the bridge
  client's TeamSpeak description, or in its away message if the server does not
  let it edit the description. Disable with `BRIDGE_TEAMSPEAK_ROSTER_STATUS=false`,
  for example if the server moves away clients automatically.
- The Mumble control page opens automatically next to WhatsApp on the noVNC
  desktop when the native Mumble client is used.
- Local control page at `http://127.0.0.1:8080/mumble` for the native Mumble
  client: switch the bridge's channel and mute individual Mumble users for
  everyone listening through the bridge. Mutes are remembered by certificate.
  Needs a rebuilt native Mumble helper (new `overview` and `mute` operations).
- Combined mode relays channel chat between the TeamSpeak and Mumble rooms as
  `[TS] Name: text` / `[Mumble] Name: text`. Disable with `BRIDGE_CHAT_RELAY=false`.
- Combined mode announces joins/leaves in the bridge's TeamSpeak and Mumble
  channels to the other room, and privately tells each new arrival who is in the
  other room. Disable with `BRIDGE_PRESENCE_NOTICES=false`. Needs a rebuilt
  native Mumble helper (new `roster` operation).

### Fixed

- Links in messages the bridge posts to Mumble (relayed TeamSpeak chat, command
  replies) are now clickable. Mumble does not linkify plain URLs it receives.
- Outgoing calls now use the fork's current-call tracking and reject declined
  starts instead of reporting an empty call as successfully started.
- Calls use the PulseAudio microphone rather than a silent synthetic stream.
- Mumble settings (audio setup, certificate, wizard state) now survive container
  restarts. Mumble 1.3 only saves them on a clean exit, so stopping the
  container now quits Mumble through its own Quit action instead of SIGTERM.

### Added

- `!wa` chat commands in Mumble mode. A self-deafened `<user>-Bot` Mumble user
  follows the bridge client's channel and answers prefixed channel messages
  and private messages. `BRIDGE_COMMANDER_UIDS` takes Mumble certificate hashes
  there; `MUMBLE_BOT_URI` optionally sets a separate bot identity or server.
- Clickable noVNC taskbar and system tray for switching to hidden or minimized
  windows, with an on-demand tiling button using the existing Openbox desktop.
- Optional Mumble audio backend with `BRIDGE_VOICE_BACKEND=mumble`, server
  auto-connect through `MUMBLE_URI`, and a persistent client profile. Mumble
  builds skip TeamSpeak and its license requirement; TeamSpeak remains the default.
- `BRIDGE_FORCE_WEB_CALLING` (default `true`) enables the fork's experimental,
  session-local calling gate override and engine initialization after login,
  preserving the successful call setup across browser and container restarts.

## [0.1.1]

### Fixed

- `bridge-bot` no longer crash-loops after WhatsApp ends the linked-device
  session. The pinned `whatsapp-web.js` fork (`4aa5506`) no longer leaves
  unhandled promise rejections in its `framenavigated` handler, which killed
  the bot on every start with `Execution context was destroyed`. It also
  reports `LOGOUT` once per logout instead of once per navigation.
- After a logout the bot keeps Chromium open on the WhatsApp QR screen, logs
  how to re-link the device via noVNC, and resumes its ready detection once
  the device is linked again.
- A failed WhatsApp readiness check during startup no longer aborts the bot.

### Added

- `awaitingQr` in `GET /api/v1/health` and `!wa status` while WhatsApp waits
  for a QR scan.
- A process-level `unhandledRejection` guard: Puppeteer navigation races are
  logged and ignored; any other unhandled rejection still exits so supervisor
  restarts the bot.

### Changed

- Supervisor retries `bridge-bot` up to 50 times before marking it `FATAL`.

## [0.1.0]

### Added

- Project version validation and bump tooling.
- Runtime version reporting through `GET /api/v1/health`.
- GitHub Actions validation and automated GitHub Releases for version tags.
- Initial development release.

[Unreleased]: https://github.com/lokoamigo/whatsapp-teamspeak-bridge/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/lokoamigo/whatsapp-teamspeak-bridge/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/lokoamigo/whatsapp-teamspeak-bridge/releases/tag/v0.1.0
