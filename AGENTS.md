# AGENTS.md

Hinweise fuer Coding-Agents in diesem Repository.

## Projektkontext

Dieses Projekt baut einen einzelnen Docker-Container als WhatsApp-Web-zu-TeamSpeak-Audio-Bridge. Im Container laufen Chromium/WhatsApp Web, TeamSpeak 3 Client, ClientQuery, PulseAudio, Xvfb, noVNC und ein Node-Bot auf Basis eines gepinnten `whatsapp-web.js`-Forks.

Der Node-Bot in `bot/bridge-bot.js` ist der Besitzer der sichtbaren Chromium-Instanz. Keine zweite Selenium-, ChromeDriver- oder parallele Browsersteuerung einfuehren.

`BRIDGE_VOICE_BACKEND=teamspeak-mumble` verbindet beide Voice-Kanaele und WhatsApp.
PulseAudio laedt die sechs Kreuzverbindungen aus `bot/audio/graph.js`. TeamSpeak
und ClientQuery laufen zusammen mit dem nativen Mumble-Client. Kanalwechsel
erfolgen durch Server-Operatoren. Audio-Test: `bash tests/audio-routing/run.sh`.

`BRIDGE_VOICE_BACKEND=mumble` waehlt alternativ den Mumble-Client statt TeamSpeak.
`BRIDGE_MUMBLE_CLIENT=native` ersetzt die GUI und den separaten Bot durch
`native/mumble` (Rust, eine Audio-/Chat-Verbindung). Standard bleibt `gui`.
Der native Client importiert die vorhandene GUI-Identitaet unveraendert nach
`/data/mumble/native`; bei Migrationsfehlern keine Ersatzidentitaet erzeugen.
Node verwendet dann `bot/mumble/native.js` und einen privaten Unix-Socket.
`bot/mumble/command-handler.js` ist der gemeinsame Befehlspfad beider Modi.
Native Tests: Rust-Builder-Stage und `bash tests/mumble-native/run.sh`, siehe
`native/mumble/README.md`. Kanalwechsel erfolgen im nativen Modus als eigener
Nutzer mit Enter/Traverse statt als zweiter Bot mit Move. `MUMBLE_BOT_URI`
wird nur im GUI-Modus verwendet. Diagnose: `bridge-mumble --status`.
`MUMBLE_URI` steuert dessen Auto-Connect; das persistente Profil liegt unter
`/data/mumble`. Mumble nutzt dieselben PulseAudio-Geraete (`ts_out`/`wa_mic`)
wie TeamSpeak. Mumble 1.3 speichert `Mumble.conf` nur beim sauberen
Beenden; `start-mumble` faengt SIGTERM ab und beendet Mumble per Ctrl+Q. Fuer
das Mumble-Programm in Supervisor deshalb `stopasgroup=false` beibehalten. Im Mumble-Modus bleiben TeamSpeak und ClientQuery-Dienste
gestoppt. Die `!wa`-Befehle laufen dann ueber den Mumble-Chat. Im GUI-Modus:
`bot/mumble/commands.js` verbindet einen eigenen, tauben Bot-Nutzer
(`bot/mumble/client.js`, Mumble-TCP-Protokoll ohne Abhaengigkeiten) mit dem
Server aus `MUMBLE_URI`/`MUMBLE_BOT_URI`. Bot-Zertifikat und gepinnte
Server-Fingerprints liegen unter `/data/mumble/bridge-bot`. Tests:
`npm test` (Unit) und `tests/mumble-commands/run.sh` (E2E gegen einen
Mumble-Server in Docker).
Beim Backend-Wechsel mit `make restart` auch neu bauen: Mumble-Builds enthalten
keinen TeamSpeak-Client und benoetigen dessen Lizenzbestaetigung nicht.

## Wichtige Sicherheitsregeln

- Keine persistenten WhatsApp- oder TeamSpeak-Daten loeschen.
- Niemals `docker compose down -v` ausfuehren.
- Das Docker-Volume `bridge-data` enthaelt Login-, Profil- und TeamSpeak-Konfigurationsdaten und muss erhalten bleiben.
- `.env` kann echte Secrets enthalten. Werte daraus nicht in Antworten, Logs, Commits oder Dokumentation uebernehmen.
- Keine unaufgeforderten destruktiven Git-Kommandos wie `git reset --hard` oder `git checkout -- <file>` verwenden.

## Wichtige Dateien

- `Dockerfile`: Multi-Stage-Build. `node-deps` installiert Node-Abhaengigkeiten; die Runtime enthaelt Node, Chromium, TeamSpeak, PulseAudio, Supervisor und noVNC, aber kein npm/git.
- `docker-compose.yml`: Container-Konfiguration, persistentes Volume, noVNC-Port `6080`, ClientQuery-Relay-Port `25640`.
- `Makefile`: Komfort-Targets fuer Compose. `make build` baut nur das Image; `make restart` baut und ersetzt den Container ohne Volume-Reset.
- `bot/bridge-bot.js`: Einstiegspunkt; startet WhatsApp-Client, HTTP-API und den TeamSpeak- bzw. Mumble-Befehlskanal.
- `bot/config.js` / `bot/state.js`: Alle Umgebungsvariablen (einmalig geparst) und der gemeinsame Laufzeitzustand.
- `bot/commands.js`: `!wa`-Befehlssatz, gemeinsam fuer TeamSpeak und Mumble. `bot/contacts.js`: Nummern-Normalisierung und Kontaktgruppen.
- `bot/whatsapp/`: `client.js` (einziger Chromium-Besitzer, Event-Verdrahtung), `calls.js` (Anrufe, Auto-Accept), `microphone.js` (In-Call-Mikrofonwahl), `readiness.js`, `messages.js` (`!invite`), `channel-polls.js` + `poll-vote-hook.js` (`!switchChannel`), `call-activity.js` + `call-announcements.js` (Join-/Leave-Hinweise im Voice-Kanal).
- `bot/voice-channels.js`: Backend-neutrale Kanalwahl fuer `!switchChannel`; das aktive Backend registriert seine Kanalsteuerung in `state.voiceChannels` unter dem Backend-Namen.
- `bot/teamspeak/`: `client-query.js` (ClientQuery-Verbindung), `protocol.js` (Escaping/Parsing), `channels.js` (Kanalsteuerung), `command-listener.js`.
- `bot/mumble/`: Mumble-Protokoll-Client, Befehls-Bot, dessen Start und `channels.js` (verschiebt den Bridge-Nutzer; der Bot-Nutzer braucht die ACL-Berechtigung Move).
- `bot/mumble/roster-comment.js`: Zeigt die Personen im TeamSpeak-Kanal als Mumble-Kommentar der Bridge (nur kombinierter Modus).
- `bot/teamspeak/roster-status.js`: Zeigt die Personen im Mumble-Kanal in der TeamSpeak-Beschreibung der Bridge (nur kombinierter Modus). Nicht auf die Abwesenheitsnachricht ausweichen: Abwesend schaltet das Mikrofon stumm.
- `bot/audio/router.js`: Ereignisgesteuertes Audio-Routing im vorhandenen Node-Prozess (`pactl subscribe`, langsamer Reparatur-Check). Kein eigener Supervisor-Dienst.
- `bot/audio/pulse.js`, `bot/api/server.js`: PulseAudio-Helfer und lokale HTTP-API.
- `bot/api/mumble.js`, `bot/api/public/`: Lokale Steuerseite `/mumble` (Kanalwechsel, lokales Stummschalten; nur nativer Client). `bot/mumble/control-window.js` oeffnet sie als zweites Fenster im Chromium des Bots. Host-/Origin-Pruefung beibehalten, die API hat keine Anmeldung.
- `rootfs/etc/pulse/bridge.pa`: Virtuelle PulseAudio-Geraete und Audio-Routen.
- `rootfs/etc/supervisor/conf.d/bridge.conf`: Prozessliste fuer Supervisor.
- `rootfs/usr/local/bin/start-*`: Startskripte fuer die einzelnen Dienste.
- `README.md`: Bedienung, Audiofluss und Diagnose.

## TeamSpeak-Befehle

Der Standard-Prefix ist `!wa`.

- `!wa status`: WhatsApp-/Bot-Status.
- Eingehende WhatsApp-Anrufe werden automatisch ueber die Call-API des gepinnten `whatsapp-web.js`-Forks angenommen.
- `!wa accept`: Manueller Fallback zum Annehmen des aktuell sichtbaren eingehenden WhatsApp-Anrufs.
- `!wa call <nummer|kontaktgruppe> [...mehr]`: Neuen WhatsApp-Call starten. Wenn bereits ein Call laeuft, automatisch Teilnehmer zum aktiven Call hinzufuegen.
- `!wa callgroup <kontaktgruppe>` / `!wa groupcall ...`: Gruppen-Call mit mehreren einzelnen Kontakten starten.
- `!wa add <nummer> [...mehr]`: Kontakte zum aktiven WhatsApp-Call einladen.
- `!wa hangup`: Aktiven Call beenden.

`BRIDGE_CONTACT_GROUPS` ist eine JSON-Map aus lokal benannten Gruppen auf Telefonnummern, z. B. `{"support":["+491701234567","+491761234567"]}`. Das sind keine WhatsApp-Chatgruppen; `@g.us` bleibt absichtlich abgewiesen.

## WhatsApp-Befehle

- `!invite`: Wenn ein WhatsApp-Anruf aktiv ist, wird der Sender der WhatsApp-Nachricht in den laufenden Call eingeladen. Wenn kein Call aktiv ist, erfolgt keine Aktion. In WhatsApp-Gruppenchats gilt `message.author` als einzuladender Sender; die Gruppe selbst wird nicht eingeladen.

`BRIDGE_WHATSAPP_INVITE_COMMAND` konfiguriert den WhatsApp-Textbefehl, Standard ist `!invite`.
`BRIDGE_AUTO_ACCEPT_POLL_MS` konfiguriert den Poll-Fallback fuer eingehende Anrufe, Standard ist `5000`.

## Audio-Routing

Erwarteter Audiofluss:

```text
TeamSpeak-Wiedergabe -> ts_out -> ts_out.monitor -> ts_mic -> WhatsApp-Mikrofon
WhatsApp-Wiedergabe  -> wa_out -> wa_out.monitor -> wa_mic -> TeamSpeak-Mikrofon
```

Typische GUI-Einstellungen:

- TeamSpeak Playback: `whatsapp_to_teamspeak`
- TeamSpeak Capture: `whatsapp_to_teamspeak_Microphone`
- WhatsApp/Chromium Microphone: `teamspeak_to_whatsapp_Microphone`

## Validierung

Nach Codeaenderungen am Bot:

```bash
for f in $(find bot -name '*.js'); do node --check "$f"; done
npm test
docker compose config
make restart
docker compose ps
docker compose exec bridge supervisorctl status
```

Nach PulseAudio-/Routing-Aenderungen zusaetzlich:

```bash
docker compose exec -u bridge bridge pactl list short sinks
docker compose exec -u bridge bridge pactl list short sources
docker compose exec -u bridge bridge pactl list short sink-inputs
docker compose exec -u bridge bridge pactl list short source-outputs
```

Runtime-Image grob pruefen:

```bash
docker compose exec bridge sh -lc 'command -v node'
docker compose exec bridge sh -lc 'command -v npm'
docker compose exec bridge sh -lc 'command -v git'
```

Fuer das aktuelle Multi-Stage-Image ist `node` erwartet, `npm` und `git` in der Runtime nicht.

## Build-/Betriebshinweise

- Fuer normale Aenderungen `docker compose up -d --force-recreate --build` verwenden.
- Alternativ `make restart` verwenden; `make build` baut nur das Image.
- Kein Volume-Reset fuer Tests.
- noVNC ist lokal auf `127.0.0.1:6080` gebunden.
- ClientQuery ist extern als `127.0.0.1:25640` erreichbar und wird intern zum TeamSpeak-Plugin-Port weitergeleitet.
- WhatsApp-Web-Call-Funktionen sind von internen WhatsApp-Web-APIs abhaengig. Bei Call-Automation defensive Fehlertexte bevorzugen und nicht stillschweigend falsches Verhalten annehmen.
