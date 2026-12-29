# WhatsApp-Web ↔ TeamSpeak-/Mumble-Audio-Bridge

Ein einzelner Linux-Container mit:

- Chromium + WhatsApp Web
- TeamSpeak 3 Client 3.6.2
- Mumble als Alternative oder gemeinsam mit TeamSpeak
- ClientQuery-Plugin als Bot-/Fernsteuerungsschnittstelle
- virtuellen PulseAudio-Geräten für Wiedergabe und Aufnahme
- noVNC-Weboberfläche für QR-Code und GUI
- persistentem Docker-Volume für WhatsApp-Login und Voice-Client-Konfiguration

## Audiofluss

```text
TeamSpeak-Wiedergabe -> ts_out -> ts_out.monitor -> ts_mic -> WhatsApp-Mikrofon
WhatsApp-Wiedergabe  -> wa_out -> wa_out.monitor -> wa_mic -> TeamSpeak-Mikrofon
```

Es wird keine physische Soundkarte benötigt.
Im Mumble-Modus ersetzt Mumble TeamSpeak in diesem Audiofluss. Die internen
Gerätenamen `ts_out`, `ts_mic`, `wa_out` und `wa_mic` bleiben dabei erhalten,
damit Chromium sein gespeichertes Mikrofon weiterverwenden kann.

## Voraussetzungen

- Docker Engine mit Docker Compose v2
- Linux-Host auf `amd64/x86_64`
- mindestens etwa 2 CPU-Kerne und 3–4 GB RAM empfohlen
- ein WhatsApp-Konto und Zugang zum gewünschten TeamSpeak- oder Mumble-Server

## 1. Konfiguration

```bash
cp .env.example .env
nano .env
```

Mindestens ändern:

```dotenv
TS3_LICENSE_ACCEPTED=YES
VNC_PASSWORD=ein-langes-zufaelliges-passwort
```

Mit `TS3_LICENSE_ACCEPTED=YES` bestätigst du, dass du die TeamSpeak-Lizenz gelesen hast und akzeptierst. Der Build lädt den proprietären Client direkt von der offiziellen TeamSpeak-Download-Domain; das fertige Image sollte nicht öffentlich weiterverteilt werden, ohne die Lizenzbedingungen zu prüfen.

Optionaler Auto-Connect als Bot-artiger Client:

```dotenv
TS3_URI=ts3server://ts.example.org?port=9987&nickname=WhatsAppBridge
```

Passwörter, Channel-Namen und Sonderzeichen müssen in der URI URL-kodiert werden. Alternativ später im GUI verbinden und als Bookmark mit Auto-Connect speichern.

### TeamSpeak und Mumble gleichzeitig verbinden

Mit `BRIDGE_VOICE_BACKEND=teamspeak-mumble` verbindet die Bridge den aktuellen
TeamSpeak-Kanal mit dem aktuellen Mumble-Kanal, sobald beide Clients verbunden
sind. Ein WhatsApp-Anruf kommt als dritter Teilnehmer hinzu. Auch während der
QR-Anmeldung und nach dem Auflegen können die beiden Voice-Kanäle miteinander
sprechen.

Für diesen Modus in `.env` die TeamSpeak-Lizenzbestätigung wie oben setzen,
`TS3_URI` und `MUMBLE_URI` mit den gewünschten Startkanälen eintragen und mit
`make restart` bauen und starten. Die Bridge verwendet automatisch den nativen
Mumble-Client und die gespeicherten Identitäten. Der TeamSpeak-Desktop bleibt
über noVNC erreichbar. Für freihändiges Sprechen im TeamSpeak-Aufnahmeprofil
Sprachaktivierung wählen.

| Client | Wiedergabe | Aufnahme | Hörbare Gegenstellen |
|---|---|---|---|
| TeamSpeak | `ts_out` | `wa_mic` | Mumble und WhatsApp |
| Mumble | `mumble_out` | `mumble_mic` | TeamSpeak und WhatsApp |
| WhatsApp | `wa_out` | `ts_mic` | TeamSpeak und Mumble |

Server-Operatoren können jeden Bridge-Nutzer unabhängig in einen anderen Kanal
verschieben. Audio und aktivierte Anruf-Hinweise folgen dem jeweiligen Nutzer.
`!switchChannel` in WhatsApp erklärt diese Kanalwahl. Für TeamSpeak-Befehle
und -Hinweise den ClientQuery-API-Key einrichten. `BRIDGE_COMMANDER_UIDS` nimmt
TeamSpeak-UIDs und Mumble-Zertifikathashes gemeinsam als kommagetrennte Liste
auf. Beide Server unterstützen die bestehenden `!wa`-Befehle. Antworten gehen
privat an den Absender auf demselben Server.

Kanal-Chat wird zwischen beiden Räumen gespiegelt: Eine Nachricht im
TeamSpeak-Kanal der Bridge erscheint im Mumble-Kanal als `[TS] Name: Text` und
umgekehrt als `[Mumble] Name: Text`. Private Nachrichten, Server-Chat, `!wa`-Befehle
und die eigenen Hinweise der Bridge werden nicht weitergegeben. Nachrichten werden
auf 900 Byte gekürzt; bei einem Ansturm verwirft die Bridge überzählige Nachrichten
(höchstens 8 wartende je Richtung), damit TeamSpeaks Flood-Schutz den Bridge-Client
nicht trennt. Mit `BRIDGE_CHAT_RELAY=false` ist das Spiegeln abgeschaltet.

Beide Räume erfahren voneinander: Betritt oder verlässt jemand den Bridge-Kanal
auf einer Seite, meldet die Bridge das im Chat der anderen Seite
(`[TS] joined: Alice` / `[Mumble] left: Bob`). Wer neu hinzukommt, erhält
zusätzlich privat die Liste der Personen im anderen Raum. Die Bridge prüft alle
3 Sekunden; nach Verbindungsabbrüchen oder einem Kanalwechsel der Bridge wird
still neu abgeglichen. Mit `BRIDGE_PRESENCE_NOTICES=false` abschaltbar.

Wer gerade im TeamSpeak-Kanal der Bridge ist, steht in Mumble jederzeit im
Kommentar des Bridge-Nutzers (Sprechblasen-Symbol neben dem Namen). Die Bridge
aktualisiert ihn innerhalb weniger Sekunden und überschreibt dabei einen selbst
gesetzten Kommentar dieses Nutzers. Mit `BRIDGE_MUMBLE_ROSTER_COMMENT=false`
abschaltbar.

Umgekehrt stehen die Personen im Mumble-Kanal in der TeamSpeak-Beschreibung des
Bridge-Clients, z. B. `Mumble (2): Max, Mia` (höchstens 200 Byte, eine vorhandene
Beschreibung wird überschrieben). Dafür braucht die TeamSpeak-Identität der Bridge
eine Berechtigung: zuerst `b_client_modify_own_description` versuchen; je nach Server
ist stattdessen `b_client_modify_description` nötig, womit die Bridge auch fremde
Beschreibungen ändern dürfte. Fehlt sie, steht ein Hinweis im Bot-Log; eine später
erteilte Berechtigung wirkt ab der nächsten Änderung im Mumble-Kanal. Mit
`BRIDGE_TEAMSPEAK_ROSTER_STATUS=false` abschaltbar.

Bei verzerrtem Mumble-Ton zeigt `docker compose exec bridge bridge-mumble --status`
Empfangszähler je Mumble-Sitzung und Übersteuerungen in der Mumble-Mischung.
Für einen Vergleich denselben Satz über Desktop und Telefon sprechen und
die Zähler direkt danach ablesen. Die [native Mumble-Dokumentation](native/mumble/README.md)
erläutert die Felder.

`!wa status` zeigt im kombinierten Modus die beiden Voice-Kanäle, den
Verbindungs- und Audiostatus sowie den WhatsApp-Anrufstatus.

Wer in `BRIDGE_COMMANDER_UIDS` eingetragen ist, kann im kombinierten Modus
den jeweiligen Bridge-Nutzer mit `!wa switch mumble "Besprechung 1"` oder
`!wa switch teamspeak Support` gezielt verschieben. Die Server-Berechtigungen
des Bridge-Nutzers gelten weiterhin.

### Mumble statt TeamSpeak

Für Mumble in `.env` setzen:

```dotenv
BRIDGE_VOICE_BACKEND=mumble
MUMBLE_URI=mumble://WhatsAppBridge@mumble.example.org:64738/Bridge
```

Standard ist `BRIDGE_MUMBLE_CLIENT=gui`. In diesem Modus ist `MUMBLE_URI`
optional; ohne URI erfolgt die Serverauswahl im noVNC-Desktop.
Das [Mumble-URI-Format](https://www.mumble.info/documentation/user/mumble-url/)
unterstützt Benutzername, Serverpasswort, Port und Kanalpfad, zum Beispiel
`mumble://WhatsAppBridge:serverpasswort@mumble.example.org:64738/Parent/Bridge`.
Sonderzeichen in Benutzername, Passwort und Kanalnamen URL-kodieren.
Die URI vertraulich behandeln, wenn sie ein Passwort enthält.

Danach mit `make restart` bauen und starten. Mumble-Builds laden TeamSpeak und
ClientQuery nicht herunter und benötigen kein `TS3_LICENSE_ACCEPTED=YES`.
Ein Wechsel des Backends erfordert ebenfalls `make restart`, damit Image und
Laufzeitkonfiguration zusammenpassen. Standard bleibt `teamspeak`.

Beim ersten Start über noVNC die Mumble-Einrichtung und gegebenenfalls den
Serverzertifikat-Dialog abschließen. Zertifikate, Identität und Einstellungen
bleiben unter `/data/mumble` im bestehenden `bridge-data`-Volume erhalten.
Mumble 1.3 schreibt seine Einstellungen nur beim sauberen Beenden. Beim Stoppen
schließt `start-mumble` daher offene Dialoge und beendet Mumble über dessen
eigene Quit-Aktion (`stop_grace_period: 30s`). `docker kill` oder ein harter
Absturz verwerfen seit dem letzten Start geänderte Mumble-Einstellungen.
Die WhatsApp- und TeamSpeak-Profile bleiben beim Backend-Wechsel erhalten.

Unter **Configure → Settings** die [Mumble-Audioeinstellungen](https://www.mumble.info/documentation/user/audio-settings/)
für die Bridge setzen:

- Audio Input und Output: System **PulseAudio**, Gerät **Default**.
- Audio Input: Übertragung **Continuous**, damit WhatsApp ohne Tastendruck übertragen wird.
- Echo-Unterdrückung und automatische Absenkung anderer Anwendungen deaktivieren.
- Text-to-Speech und Ereignistöne deaktivieren, damit diese nicht an WhatsApp übertragen werden.

Das Startskript und der Audio-Router legen Mumble-Wiedergabe auf `ts_out` und
Mumble-Aufnahme auf `wa_mic`. Bei manuell gewählten Geräten entsprechend
`TeamSpeak_to_WhatsApp` für die Wiedergabe und
`WhatsApp_to_TeamSpeak_Microphone` für die Aufnahme auswählen; diese Namen
gelten aus Kompatibilitätsgründen auch im Mumble-Modus.

Mumble wird als Audio-Client verwendet. `!wa`-Textbefehle funktionieren über
den Mumble-Chat (siehe [Steuerung per Mumble-Chat](#steuerung-per-mumble-chat)).
`!switchChannel`, `!invite` und die HTTP-Status-API bleiben verfügbar;
`!switchChannel` benötigt im GUI-Modus die Move-Berechtigung für den
Bot-Nutzer (siehe unten). Der native Client wechselt seinen eigenen Kanal.
TeamSpeak, ClientQuery-Relay und ClientQuery-Watchdog bleiben im Mumble-Modus
gestoppt; entsprechend ist Port `25640` dann ohne Funktion.

### Nativer Mumble-Client mit einem Konto

Mit `BRIDGE_MUMBLE_CLIENT=native` ersetzt ein kleiner Rust-Prozess die
Mumble-GUI und den separaten Chat-Bot. Ein einziges Konto übernimmt Audio,
`!wa`-Befehle, Antworten, Kanalwechsel und Call-Hinweise. `MUMBLE_BOT_URI`
wird in diesem Modus nicht verwendet. Chromium bleibt im Besitz des Node-Bots.

```dotenv
BRIDGE_VOICE_BACKEND=mumble
BRIDGE_MUMBLE_CLIENT=native
MUMBLE_URI=mumble://WhatsAppBridge@mumble.example.org:64738/Bridge
MUMBLE_NATIVE_BITRATE=32000
```

`MUMBLE_URI` ist im nativen Modus erforderlich. Der Client startet Audio erst,
nachdem der Server den Eintritt in den URI-Kanal bestätigt hat. Für einen
Kanalwechsel gelten die normalen **Enter/Traverse**-Berechtigungen; ein zweites
Konto mit **Move** ist nicht nötig. `BRIDGE_COMMANDER_UIDS` behält seine
Bedeutung als Liste erlaubter Mumble-Zertifikat-Hashes.

Beim ersten Start importiert der Client die vorhandene Identität aus
`/data/mumble/.config/Mumble/Mumble.conf` nach
`/data/mumble/native/identity.pem`. Die GUI-Datei wird nicht verändert.
Eine nicht lesbare Identität führt zum Fehler statt zu einem neuen Zertifikat.
Ohne vorhandenes GUI-Profil wird eine neue persistente Identität erstellt.
Alternativ lässt sich vor dem ersten nativen Start mit
`MUMBLE_NATIVE_IDENTITY_IMPORT=/data/mumble/identity.p12` ein PEM- oder
PKCS#12-Export importieren; für geschützte Exporte dient
`MUMBLE_NATIVE_IDENTITY_PASSWORD`. Bereits vorhandene native Identitäten
werden beibehalten. Private Schlüssel und Passwörter nicht in Logs oder Git
übernehmen.

Vorhandene SHA-256-Server-Pins des Chat-Bots werden übernommen. Weitere
Serverzertifikate werden beim ersten Verbinden gepinnt; Änderungen werden
abgewiesen. Die Pins liegen in `/data/mumble/native/known-servers.json`.

Der native Client verwendet direkt `wa_mic` für Aufnahme und `ts_out` für
Wiedergabe: 48 kHz Mono, 20-ms-Opus-Pakete und standardmäßig 32 kbit/s
(`MUMBLE_NATIVE_BITRATE`: 8000–64000). Er mischt gleichzeitige Sprecher,
sendet nur bei Tonaktivität oberhalb etwa -50 dBFS RMS und beendet eine
Übertragung nach 300 ms Stille. `transmitting` im Status zeigt diese Aktivität.
Er begrenzt Puffer und Sprecherzustand und unterstützt verschlüsseltes UDP mit
TCP-Fallback. Netzwerk- und PulseAudio-Ausfälle werden automatisch behandelt.
Audio und Chat bleiben im selben Konto; der Node-Bot kommuniziert über einen
privaten Unix-Socket mit dem nativen Prozess.

Nach der Auswahl mit `make restart` neu bauen und starten. Diagnose:

```bash
docker compose exec bridge supervisorctl status mumble-native bridge-bot
docker compose exec -u bridge bridge bridge-mumble --status
```

Die zweite Abfrage zeigt Verbindung, Audio-Bereitschaft, Transport und
Paket-Zähler; der Container-Healthcheck prüft im nativen Modus auch diese
Bereitschaft. `mumble`, TeamSpeak und ClientQuery bleiben dann gestoppt.
Für den Rückweg `BRIDGE_MUMBLE_CLIENT=gui` setzen und `make restart` ausführen.
Das alte GUI-Profil bleibt erhalten. Bei einer neuen Installation ohne früheres
GUI-Profil muss die native Identität bei Bedarf als PKCS#12 exportiert und in
der GUI importiert werden, um dieselbe Registrierung weiterzuverwenden.

Build, native Tests und Protokoll-Abhängigkeit sind unter
[`native/mumble`](native/mumble/README.md) beschrieben. Live-WhatsApp-Anrufe
nach einer Umstellung zusätzlich in beide Richtungen prüfen.

### Mumble-Steuerseite

Mit dem nativen Client (auch im kombinierten Modus) zeigt
<http://127.0.0.1:8080/mumble> alle Mumble-Kanäle und Nutzer. Dort lässt sich
die Bridge in einen anderen Kanal verschieben und einzelne Nutzer stummschalten.

Im noVNC-Desktop öffnet der Bot die Seite beim Start automatisch in einem
eigenen Fenster rechts neben WhatsApp. Im Headless-Modus entfällt das Fenster.
Ist der Desktop schmaler als 1310 Pixel, liegt es stattdessen hinter WhatsApp
und ist über die Taskleiste erreichbar.
Ein geschlossenes Fenster erscheint erst beim nächsten Bot-Start wieder; die
Seite bleibt im normalen Browser erreichbar.

- Stummschalten wirkt nur in der Bridge: WhatsApp und TeamSpeak hören die Person
  nicht mehr, andere Mumble-Nutzer weiterhin. Der Chat bleibt unverändert.
- Nutzer mit Zertifikat bleiben auch nach einem Neustart stumm; gespeichert wird
  in `/data/mumble/native/muted-users.json`. Ohne Zertifikat gilt die
  Stummschaltung nur bis zur nächsten Verbindung.
- Die Seite hat keine Anmeldung und akzeptiert nur Aufrufe über `localhost` oder
  `127.0.0.1`. Für den Fernzugriff einen SSH-Tunnel verwenden:
  `ssh -L 8080:127.0.0.1:8080 <host>`. Den Port nicht öffentlich freigeben.

### Browsermodus für nativen Mumble

Der Container startet zunächst im Wartungsmodus mit sichtbarem Chromium.
Nach dem Verknüpfen von WhatsApp lässt sich der Desktop für den laufenden
Betrieb abschalten und bei Bedarf wieder öffnen.

```bash
docker compose exec bridge bridge-browser-mode status
docker compose exec bridge bridge-browser-mode headless
docker compose exec bridge bridge-browser-mode maintenance
```

Führe den Wechsel zwischen Anrufen aus. Er startet den WhatsApp-Bot samt
Chromium neu und unterbricht laufende Anrufe. Beide Modi verwenden dasselbe
Chromium-Profil und dieselbe WhatsApp-Anmeldung. Die Auswahl bleibt in
`/data/browser-mode` beim Neustart und Ersetzen des Containers erhalten.
Im Headless-Modus läuft die noVNC-Webseite für den Healthcheck weiter.
Für eine Desktop-Verbindung und QR-Anmeldung zuerst `maintenance` wählen.
TeamSpeak und Mumble mit GUI benötigen weiterhin den Desktop.

## 2. Bauen und starten

```bash
docker compose build --pull
docker compose up -d
docker compose logs -f
```

Der TeamSpeak-Installer wird beim Build vollständig nicht-interaktiv ausgeführt. Das Dockerfile speist die erforderliche RETURN-/`y`-Eingabe ein und beendet den Lizenz-Pager automatisch; bei älteren Projektständen führte diese Abfrage zu einer endlosen `Please type y to accept`-Schleife.

Status prüfen:

```bash
docker compose ps
```

Nach Änderungen an den Startskripten oder der PulseAudio-Konfiguration das Image
neu bauen und den Container vollständig ersetzen:

```bash
docker compose down
docker compose build --pull --no-cache
docker compose up -d
```

## 3. WhatsApp-QR-Code öffnen

Auf dem Docker-Host im Browser:

```text
http://127.0.0.1:6080/
```

VNC-Passwort eingeben, in Chromium den WhatsApp-QR-Code scannen und die Mikrofonfreigabe bestätigen. Durch das persistente Volume bleibt die gekoppelte WhatsApp-Sitzung bei Container-Neustarts normalerweise erhalten.

Läuft Docker auf einem entfernten Server, die Ports nicht offen ins Internet stellen. Stattdessen lokal tunneln:

```bash
ssh -L 6080:127.0.0.1:6080 \
    -L 9222:127.0.0.1:9222 \
    -L 25640:127.0.0.1:25640 \
    user@docker-host
```

Danach weiterhin `http://127.0.0.1:6080/` lokal öffnen.

### Fenster im noVNC-Desktop

Eine dauerhaft sichtbare Taskleiste am unteren Bildschirmrand zeigt offene
und minimierte Fenster. Ein Klick holt ein Fenster nach vorn; ein weiterer
Klick auf das aktive Fenster minimiert es. Fenster anderer Arbeitsflächen
sind ebenfalls erreichbar. Rechts erscheinen die Tray-Symbole, etwa wenn
ein Voice-Client sein Hauptfenster in den System-Tray verbirgt.

Der Kachel-Button links (**Tile windows**) stellt minimierte Fenster der
aktuellen Arbeitsfläche wieder her und ordnet normale Fenster in einem
Raster an. Maximierte Fenster werden verkleinert; Dialoge und Assistenten
bleiben frei verschiebbar. Die Taskleiste bleibt außerhalb der Fensterfläche.
Anwendungen mit einer festen Mindestgröße können bei kleinen Auflösungen
trotzdem überlappen.

Openbox bleibt der Window-Manager. Die Anordnung erfolgt auf Klick, damit
neue Dialoge oder Anrufe keine Fenster unerwartet verschieben. Bei wenig
Platz `DISPLAY_WIDTH`/`DISPLAY_HEIGHT` in `.env` erhöhen und `make restart`
ausführen. In noVNC über **Settings → Scaling mode → Local Scaling** den
gesamten Desktop einpassen.

## 4. TeamSpeak einrichten (auch im kombinierten Modus)

Der Client startet parallel im selben noVNC-Desktop.

1. Lizenz-/Erstdialoge bestätigen.
2. Server verbinden oder `TS3_URI` verwenden.
3. Unter Audio/Capture und Playback jeweils das **Default-/PulseAudio-Gerät** verwenden.
4. Unter `Tools/Extras -> Options -> Addons/Plugins` prüfen, dass **ClientQuery** aktiv ist.
5. In den ClientQuery-Einstellungen einen API-Key erzeugen bzw. anzeigen lassen.
6. Den Key in `.env` als `TS3_CLIENTQUERY_API_KEY=...` eintragen und neu starten:

```bash
docker compose up -d --force-recreate
```

Der Plugin-Port `127.0.0.1:25639` wird im Container über `socat` auf den lokal gebundenen Host-Port `127.0.0.1:25640` weitergereicht.

Test vom Docker-Host:

```bash
nc 127.0.0.1 25640
```

Dann beispielsweise:

```text
auth apikey=DEIN_API_KEY
whoami
```

## 5. WhatsApp-Call-Bot per TeamSpeak steuern

Der Container startet Chromium jetzt über einen Node-Bot auf Basis des
gepinnten `whatsapp-web.js`-Forks mit experimenteller Web-Call-Unterstützung.
`BRIDGE_FORCE_WEB_CALLING=true` (Standard) aktiviert dabei die experimentelle
`forceWebCalling`-Option des Forks. Sie setzt das lokale Calling-Feature-Gate nur
im Speicher der Seite und initialisiert die WhatsApp-Calling-Engine nach dem
Login automatisch. Damit bleibt kein manueller DevTools-Eingriff nach einem
Neustart erforderlich. Mit `BRIDGE_FORCE_WEB_CALLING=false` lässt sich das
Verhalten deaktivieren. Die PulseAudio-Mikrofone werden über
`injectAudio: false` verwendet.

Der Bot beendet vor dem Start alte Chromium-Prozesse, entfernt nur flüchtige
Profil-Locks und öffnet WhatsApp Web anschließend frisch im persistenten Profil.
So entsteht nicht mehr neben einem vorhandenen WhatsApp-Web-Fenster ein zweites
wwebjs-Fenster.

Der Bot ist der einzige Besitzer der sichtbaren Chromium-Instanz. Dadurch gibt
es kein zweites WhatsApp-Web-Fenster und keine konkurrierende Browsersteuerung.
Der Chromium-Debug-Port ist per Compose nur lokal auf dem Docker-Host gebunden
(`127.0.0.1:${CHROMIUM_DEBUG_PORT:-9222}`) und dient ausschließlich der
Diagnose der vom Bot gestarteten WhatsApp-Web-Instanz.

Voraussetzung ist ein gesetzter `TS3_CLIENTQUERY_API_KEY`. Ohne Key bleibt der
TeamSpeak-Kommandokanal deaktiviert; WhatsApp Web startet trotzdem sichtbar,
damit QR-Code, Login und Audio weiterhin funktionieren.

Optional kannst du die Steuerung auf konkrete TeamSpeak-Identitäten begrenzen:

```dotenv
BRIDGE_COMMAND_PREFIX=!wa
BRIDGE_COMMANDER_UIDS=abcDEFghiJklMNOpqrSTUvwxYz=,zweiteUid=
BRIDGE_CONTACT_GROUPS={"support":["+491701234567","+491761234567"]}
BRIDGE_WHATSAPP_INVITE_COMMAND=!invite
BRIDGE_WHATSAPP_CHANNEL_POLL_MAX_OPTIONS=12
BRIDGE_AUTO_ACCEPT_POLL_MS=5000
BRIDGE_API_PORT=8080
```

Bleibt `BRIDGE_COMMANDER_UIDS` leer, darf jeder TeamSpeak-Nutzer Befehle
ausführen, der den Bridge-Client per Textnachricht erreichen kann.
`BRIDGE_CONTACT_GROUPS` ist eine JSON-Map fuer benannte Kontaktgruppen, die
der Bot in mehrere einzelne WhatsApp-Call-Teilnehmer aufloest.

Private Textnachricht an den TeamSpeak-Bridge-Client:

```text
!wa help
!wa status
!wa accept
!wa add +491701234567
!wa add +491701234567 +491761234567
!wa call +491701234567
!wa call +491701234567 +491761234567
!wa call support
!wa callgroup support
!wa hangup
```

`!wa add ...` lädt ausschließlich die ausdrücklich genannten Nummern in den
aktuell aktiven WhatsApp-Anruf ein. Nummern werden auf WhatsApp-IDs im Format
`<digits>@c.us` normalisiert; Gruppen-IDs werden abgewiesen.

`!wa call ...` prüft zuerst, ob bereits ein WhatsApp-Anruf läuft. In diesem Fall
wird kein zweiter Anruf gestartet; die genannten Kontakte werden stattdessen wie
bei `!wa add ...` in den aktiven Anruf eingeladen.

Eingehende WhatsApp-Anrufe werden automatisch ueber die Call-API des
gepinnten `whatsapp-web.js`-Forks angenommen. `!wa accept` bleibt als manueller
Fallback fuer den aktuell sichtbaren eingehenden Anruf verfuegbar. `!wa call
<gruppe>` und `!wa callgroup <gruppe>` nutzen keine WhatsApp-Chatgruppe,
sondern die in `BRIDGE_CONTACT_GROUPS` definierte Liste einzelner Kontakte.
WhatsApp-Gruppen-IDs (`@g.us`) werden weiterhin abgewiesen.

### Steuerung per Mumble-Chat

Im GUI-Modus verbindet sich der Bot zusätzlich als eigener Mumble-Nutzer
`<Nutzername aus MUMBLE_URI>-Bot` (ohne URI-Nutzername `WhatsAppBridge-Bot`)
mit dem Server aus `MUMBLE_URI`. Er ist stummgeschaltet und taub, überträgt also
kein Audio, und folgt dem Bridge-Client automatisch in dessen Kanal. Ist der
Bridge-Client nicht unter dem URI-Nutzernamen verbunden, betritt der Bot den
Kanal aus dem URI-Pfad. Ohne `MUMBLE_URI` bleibt die Chat-Steuerung deaktiviert.

Befehle funktionieren auf zwei Wegen, die Antwort kommt jeweils als private
Nachricht:

- im Kanal-Chat mit Prefix, z. B. `!wa status`; Kanalnachrichten ohne Prefix
  werden ignoriert,
- als private Nachricht an den Bot-Nutzer, dort auch ohne Prefix (`status`).

Der Befehlsumfang entspricht den TeamSpeak-Befehlen oben (`!wa help`).

Im nativen Modus gehen private Befehle direkt an den Audio-Nutzer aus
`MUMBLE_URI`; Kanalbefehle und private Antworten funktionieren genauso.

Im Mumble-Modus enthält `BRIDGE_COMMANDER_UIDS` statt TeamSpeak-UIDs
Mumble-Zertifikat-Hashes (SHA-1, 40 Hex-Zeichen, kommagetrennt). Ein nicht
berechtigter Nutzer bekommt seinen Hash in der Fehlermeldung angezeigt; Nutzer
ohne Zertifikat werden dann abgewiesen. Bleibt die Liste leer, darf jeder
Nutzer, der den Bot erreicht, Befehle ausführen.

Im GUI-Modus verwendet `MUMBLE_BOT_URI` optional für den Bot einen eigenen Nutzernamen,
Server, eigenes Serverpasswort oder Kanalpfad, z. B.
`mumble://WhatsAppBot:serverpasswort@mumble.example.org:64738/Bridge`.

Der Bot erzeugt beim ersten Start mit `openssl` ein eigenes Client-Zertifikat
unter `/data/mumble/bridge-bot/`. Damit kann er auf dem Server registriert oder
per ACL berechtigt werden. Ein nicht CA-signiertes Serverzertifikat wird wie im
Mumble-Client beim ersten Verbinden vertraut und in
`/data/mumble/bridge-bot/known-servers.json` gespeichert. Ändert es sich später,
verweigert der Bot die Verbindung und meldet das im Log. Nach einem
beabsichtigten Zertifikatswechsel den Eintrag aus der Datei entfernen.

`!switchChannel` aus WhatsApp verschiebt im GUI-Modus den Bridge-Client
(Nutzername aus `MUMBLE_URI`) über die Verbindung des Bot-Nutzers; der Bot folgt
ihm anschließend. Dafür braucht der Bot-Nutzer auf dem Mumble-Server die
ACL-Berechtigung **Move** im aktuellen und im Zielkanal, am einfachsten im
Root-Kanal mit Vererbung auf Unterkanäle. Dazu als Server-Admin im
Mumble-Client den Bot-Nutzer registrieren (Rechtsklick auf den Nutzer →
Register) und unter **Edit → ACL** des Root-Kanals einen Eintrag für ihn mit
*Move* anlegen. Ohne
diese Berechtigung antwortet die Bridge in WhatsApp mit einem entsprechenden
Fehler. `MUMBLE_URI` muss dafür einen Nutzernamen enthalten.

Mumble-Server begrenzen Statusänderungen und Textnachrichten pro Nutzer
(Standard: 1/s, Burst 5) und verwerfen Überzähliges kommentarlos. Der Bot hält
sich daran, Antworten können deshalb kurz verzögert ankommen.

## Anruf-Hinweise im Voice-Kanal

Die Bridge meldet im Chat ihres TeamSpeak- bzw. Mumble-Kanals, wenn ein
WhatsApp-Anruf beginnt oder endet und wenn jemand beitritt oder ihn verlässt:

```text
📞 WhatsApp call started (1 on WhatsApp).
📞 Someone joined the WhatsApp call (2 on WhatsApp).
📞 Someone left the WhatsApp call (1 on WhatsApp).
📞 WhatsApp call ended.
```

Die Hinweise enthalten bewusst weder Telefonnummern noch Kontaktnamen; die Zahl
in Klammern zählt die WhatsApp-Teilnehmer ohne die Bridge. Der Bot fragt dafür
alle `BRIDGE_CALL_ANNOUNCE_POLL_MS` (Standard `3000`) die Teilnehmerzahl ab und
meldet eine Änderung erst, wenn sie zweimal hintereinander gleich gelesen wurde.
Hinweise erscheinen daher wenige Sekunden verzögert. Mit
`BRIDGE_CALL_ANNOUNCEMENTS=false` werden sie abgeschaltet.

Im TeamSpeak-Modus schreibt der Bridge-Client selbst (ClientQuery-API-Key
erforderlich), im Mumble-Modus der Bot-Nutzer. Im Mumble-Client der Bridge
müssen Text-to-Speech und Ereignistöne deaktiviert sein (siehe oben), sonst
würden die Hinweise in den WhatsApp-Anruf vorgelesen.

## HTTP-API

Die Bridge stellt eine kleine versionierte JSON-API bereit, die standardmäßig
nur auf dem Docker-Host unter `127.0.0.1:8080` erreichbar ist. Der Port kann
mit `BRIDGE_API_PORT` geändert werden.

Den aktuellen Call-Teilnehmerstand liefert:

```bash
curl http://127.0.0.1:8080/api/v1/calls/active/participants
```

Beispielantwort bei aktivem Call:

```json
{"active":true,"callId":"...","participantCount":3,"totalParticipantCount":4}
```

Ohne aktiven Call ist `active` `false` und `participantCount` `0`. Wenn
WhatsApp Web die Teilnehmerliste für einen aktiven Call vorübergehend nicht
bereitstellt, ist `participantCount` `null` statt einer geschätzten Zahl. Der
Wert wird über die öffentliche Call-API des gepinnten `whatsapp-web.js`-Forks
ermittelt. `participantCount` zählt ausschließlich die anderen Call-Teilnehmer;
der Bridge-Account wird abgezogen. `totalParticipantCount` enthält die
unveränderte WhatsApp-Gesamtzahl einschließlich Bridge. Für einfache
Erreichbarkeitsprüfungen steht außerdem `GET /api/v1/health` bereit.
Die versionierte Route-Registry im Bot ist der vorgesehene Erweiterungspunkt
für weitere API-Funktionen.

Für den nativen Mumble-Client gibt es außerdem `GET /api/v1/mumble` (Kanäle und
Nutzer), `POST /api/v1/mumble/channel` mit `{"channelId":3}` und
`POST /api/v1/mumble/mute` mit `{"session":7,"muted":true}`. Diese Routen
verlangen einen lokalen Host-Header und bei POST `Content-Type: application/json`.

Die Health-Route nennt zusätzlich die laufende Projektversion:

```json
{"ready":true,"awaitingQr":false,"version":"0.1.1"}
```

`awaitingQr` ist `true`, solange WhatsApp nicht gekoppelt ist und Chromium
einen QR-Code anzeigt (siehe „WhatsApp-Geräteverknüpfung abgemeldet“).

WhatsApp-Nachricht an den Bridge-Account:

```text
!invite
!switchChannel
!switchChannel Support
```

Wenn ein WhatsApp-Anruf aktiv ist, lädt der Bot den Absender dieser Nachricht in
den laufenden Anruf ein. Ist kein Anruf aktiv, passiert nichts. In
WhatsApp-Gruppenchats wird der tatsächliche Nachrichtensender eingeladen, nicht
die Gruppe.

Bei einem einzelnen Voice-Backend erstellt `!switchChannel` eine WhatsApp-Umfrage mit den Kanälen des
Voice-Backends (TeamSpeak oder Mumble) außer dem aktuell aktiven Kanal des
Bridge-Clients. Ist die Auswahl durch
`BRIDGE_WHATSAPP_CHANNEL_POLL_MAX_OPTIONS` begrenzt, enthält die Umfrage als
letzte Option `show more channels`; diese Auswahl erstellt die nächste
Kanalseite. `!switchChannel <kanalname>` wechselt direkt in den exakt benannten
Kanal. Die versehentliche Schreibweise `!switchCahnnel` wird ebenfalls
akzeptiert.

Poll-Antworten werden im Bot zusätzlich über einen lokalen WhatsApp-Web-Hook auf
`WAWebAddonPollVoteTableMode.pollVoteTableMode.bulkUpsert` verarbeitet. Das ist
ein Kompatibilitäts-Shim für aktuelle WhatsApp-Web-Runtimes, in denen das
`vote_update`-Event des gepinnten `whatsapp-web.js`-Forks nicht zuverlässig die
serialisierte Parent-Message-ID liefert. Der Fork selbst wird dafür nicht
erweitert; der Hook läuft nur in der vom Bot gestarteten Browser-Session.

## Versionierung

Das Projekt verwendet [Semantic Versioning](https://semver.org/). Die
maßgebliche Version steht in `package.json`; `package-lock.json` wird durch das
Versionierungswerkzeug synchron gehalten.

Aktuelle Version anzeigen oder die Metadaten prüfen:

```bash
make version
make version-check
```

Eine Version erhöhen:

```bash
make version-bump BUMP=patch
make version-bump BUMP=minor
make version-bump BUMP=major
# oder eine konkrete SemVer-Version setzen:
make version-bump BUMP=1.0.0-rc.1
```

Vor einem Release den passenden Abschnitt in `CHANGELOG.md` ergänzen, die
Versionsänderung committen und den Commit mit `v<version>` markieren, zum
Beispiel `v0.2.0`. Optional kann die Übereinstimmung vorab geprüft werden:

```bash
make version-check-tag TAG=v0.2.0
```

Nach dem Push des Tags prüft GitHub Actions, ob Tag, `package.json` und
`package-lock.json` übereinstimmen, und erstellt automatisch das zugehörige
GitHub Release mit generierten Release Notes. Wegen der TeamSpeak-Lizenz werden
keine vorgebauten Container-Images verteilt; Nutzer bauen das Image selbst und
bestätigen die Lizenz dabei ausdrücklich. Commits und Tags werden bewusst nicht
automatisch erzeugt.

## Diagnose

Die folgenden Meldungen aus älteren Builds wurden korrigiert:

- `_XSERVTransmkdir: euid != 0`: `/tmp/.X11-unix` wird jetzt vor Xvfb als `root:root` mit Modus `1777` angelegt.
- PulseAudio-Fehler zu `/run/dbus/system_bus_socket`, `RLIMIT_NICE` oder `RTPRIO`: PulseAudio startet jetzt mit einer minimalen, hardwarefreien Konfiguration ohne D-Bus- und Realtime-Probes.
- Supervisor-Warnungen zu Root und fehlender HTTP-Authentifizierung: Root-Betrieb ist explizit deklariert und der lokale Unix-Socket ist authentifiziert.

Prozessstatus:

```bash
docker compose exec bridge supervisorctl status
```

Virtuelle Geräte:

```bash
docker compose exec -u bridge bridge pactl list short sinks
docker compose exec -u bridge bridge pactl list short sources
```

Erwartet werden mindestens:

```text
ts_out
wa_out
ts_out.monitor
wa_out.monitor
ts_mic
wa_mic
```

PulseAudio-Ströme prüfen:

```bash
docker compose exec -u bridge bridge pactl list short sink-inputs
docker compose exec -u bridge bridge pactl list short source-outputs
```

Grafischen Audiomixer öffnen:

```bash
docker compose exec -d -u bridge bridge \
  env DISPLAY=:99 PULSE_SERVER=unix:/tmp/runtime-bridge/pulse/native pavucontrol
```

### WhatsApp-Geräteverknüpfung abgemeldet

Wurde das verknüpfte Gerät am Telefon entfernt oder hat WhatsApp die Sitzung
beendet, meldet der Bot einmalig:

```text
WhatsApp Web.js disconnected: LOGOUT
WhatsApp linked device was logged out. Re-link it: open noVNC (port 6080) and scan the QR code in Chromium with WhatsApp > Linked devices.
```

Der Bot und Chromium laufen weiter, WhatsApp Web zeigt im selben Fenster einen
neuen QR-Code. Über noVNC (`http://127.0.0.1:6080/`) scannen; danach erscheint
`WhatsApp Web.js bot is ready.`. `!wa status` und `GET /api/v1/health` zeigen
bis dahin `awaitingQr=true`.

Das Chromium-Profil unter `/data/chromium` wird dabei bewusst nicht gelöscht:
WhatsApp Web räumt seine eigenen Sitzungsdaten beim Logout selbst auf, und das
Profil enthält zusätzlich Einstellungen wie die Mikrofonfreigabe. Auch die
WhatsApp-Origin-Daten (`Default/IndexedDB/https_web.whatsapp.com_*`,
`Default/Local Storage`, `Default/Service Worker`) werden nicht automatisch
entfernt, weil das Löschen bei laufendem Chromium dessen Datenbanken
beschädigen kann und für den Logout nicht nötig ist.

Builds bis `0.1.0` stürzten nach einem solchen Logout bei jedem Start mit
`Execution context was destroyed` ab (Fehler im `framenavigated`-Handler von
`whatsapp-web.js`), bis Supervisor `bridge-bot` als `FATAL` markierte. Seit
`0.1.1` ist das behoben. Supervisor versucht den Bot außerdem bis zu 50-mal
mit wachsendem Abstand neu zu starten, bevor er aufgibt. Steht `bridge-bot`
trotzdem auf `FATAL`, startet ihn
`docker compose exec bridge supervisorctl start bridge-bot` neu.

### Kein ClientQuery-Port

Im TeamSpeak-GUI prüfen, ob das Plugin aktiviert ist. Anschließend TeamSpeak oder den Container neu starten. Das Plugin lauscht intern standardmäßig auf `127.0.0.1:25639`; der Container-Relay erscheint außen als Port `25640`.

### Kein Ton in einer Richtung

Im noVNC-Desktop `pavucontrol` öffnen und prüfen:

- Chromium-Wiedergabe muss auf `WhatsApp_to_TeamSpeak`/`wa_out` liegen.
- Chromium-Aufnahme muss `TeamSpeak_to_WhatsApp_Microphone`/`ts_mic` nutzen.
- TeamSpeak-Wiedergabe muss auf `TeamSpeak_to_WhatsApp`/`ts_out` liegen.
- TeamSpeak-Aufnahme muss `WhatsApp_to_TeamSpeak_Microphone`/`wa_mic` nutzen.

Die Startskripte setzen diese Zuordnung per `PULSE_SINK` und `PULSE_SOURCE`; die sichtbaren Mikrofone sind normale PulseAudio-Remap-Sources, damit Chromium und TeamSpeak sie als Eingabegeräte erkennen. Manche GUI-Profile speichern jedoch eine zuvor manuell gewählte Hardwarequelle und müssen einmal auf „Default“ zurückgestellt werden.

Wenn WhatsApp Web im laufenden Call erst nach einem manuellen Wechsel zwischen
„Default“ und `TeamSpeak_to_WhatsApp_Microphone` Ton vom TeamSpeak-Eingang
annimmt, bedient die Bridge nach Call-Start oder Annahme wiederholt die
WhatsApp-Call-Oberfläche selbst: Sie öffnet die Mikrofon-/Lautsprecher-
Einstellungen, wählt kurz `Default` und danach
`TeamSpeak_to_WhatsApp_Microphone`. Diese Stabilisierung läuft standardmäßig
nach `3000`, `10000` und `20000` ms
(`BRIDGE_WHATSAPP_CALL_MIC_STABILIZE_DELAYS_MS`), damit WhatsApp Web auch nach
dem eigentlichen Verbindungsaufbau noch einmal angestoßen wird. Die Menüeinträge
können mit `BRIDGE_WHATSAPP_CALL_MIC_MENU_NUDGE` und
`BRIDGE_WHATSAPP_CALL_MIC_MENU_TARGET` angepasst werden. Zwischen beiden Klicks
wartet sie standardmäßig `2000` ms
(`BRIDGE_WHATSAPP_CALL_MIC_MENU_DELAY_MS`), nach dem Zielklick `3000` ms
(`BRIDGE_WHATSAPP_CALL_MIC_MENU_VERIFY_DELAY_MS`). Vor einem direkten
Einzelversuch wartet sie standardmäßig `3000` ms
(`BRIDGE_WHATSAPP_CALL_MIC_MENU_INITIAL_DELAY_MS`), nach dem Öffnen des Menüs
`500` ms (`BRIDGE_WHATSAPP_CALL_MIC_MENU_OPEN_DELAY_MS`). Innerhalb eines
Stabilisierungszeitpunkts wiederholt sie die Sequenz bis zu `3` Mal
(`BRIDGE_WHATSAPP_CALL_MIC_MENU_RETRIES`) mit `3000` ms Pause
(`BRIDGE_WHATSAPP_CALL_MIC_MENU_RETRY_DELAY_MS`), solange Chromium noch keinen
`RecordStream` für das Mikrofon geöffnet hat. Außerdem triggert die Bridge kurz
einen PulseAudio-Default-Source-Wechsel. Die Zielquelle ist standardmäßig
`ts_mic`; optional kann sie mit `BRIDGE_WHATSAPP_PULSE_SOURCE` angepasst werden.
Die kurze Ausweichquelle ist standardmäßig `wa_mic` und kann mit
`BRIDGE_WHATSAPP_PULSE_SOURCE_NUDGE` gesetzt werden.

## Wichtige Grenzen

- Das ist eine bidirektionale Telefon-/VoIP-Brücke. Teilnehmer können ihr eigenes Signal zeitversetzt zurückbekommen; Echo und Rückkopplung sind möglich. Headsets, Push-to-Talk oder eine moderierte Halbduplex-Nutzung helfen.
- WhatsApp-Web-Call-Interna und Medienverhalten können sich jederzeit ändern. Der gepinnte `whatsapp-web.js`-Fork kapselt diese experimentellen Call-Funktionen.
- Automatisiere keine unerwünschten Nachrichten, kein Spam und keine Massenkontakte. Für reguläre geschäftliche Nachrichtenautomation ist die offizielle WhatsApp Business Platform die stabilere Lösung.
- noVNC und ClientQuery sind mächtige Fernsteuerungsschnittstellen. Die Compose-Datei bindet sie deshalb standardmäßig nur an `127.0.0.1`.

## Laufzeitfix: Chromium-Profillock, TeamSpeak `libpci.so.3`, PulseAudio-Race

Bei persistenten Docker-Volumes können Chromium-Lockdateien aus einer vorherigen
Containerinstanz erhalten bleiben. Da sie den alten Container-Hostnamen und eine
alte PID enthalten, verweigert Chromium danach den Start mit
`The profile appears to be in use by another Chromium process`.

Diese Version entfernt beim Containerstart ausschließlich folgende flüchtige
Chromium-Dateien; Cookies, WhatsApp-Login und das restliche Profil bleiben erhalten:

- `SingletonLock`
- `SingletonSocket`
- `SingletonCookie`
- `DevToolsActivePort`

Zusätzlich installiert das Image `libpci3`, das der TeamSpeak-3-Client als
`libpci.so.3` benötigt. Während des Builds wird nun mit `ldd` geprüft, ob noch
eine direkt verlinkte TeamSpeak-Laufzeitbibliothek fehlt. Der Build bricht dann
mit der konkreten Liste ab, statt erst beim Containerstart zu scheitern.

PulseAudio-Autospawn ist global deaktiviert. Dadurch können `pactl`, der
Audio-Router und die Anwendungs-Warteskripte beim parallelen Start keinen zweiten
PulseAudio-Daemon erzeugen. Veraltete Runtime-Sockets werden vor dem Start des
verwalteten PulseAudio-Prozesses entfernt.

Der Audio-Router läuft im vorhandenen Node-Bot und reagiert auf
`pactl subscribe`-Ereignisse. Er verschiebt nur falsch zugeordnete Streams;
bereits korrekte Standardgeräte bleiben unverändert. Ein Reparatur-Check alle
30 Sekunden stellt fehlende virtuelle Geräte und verlorene Zuordnungen wieder
her. Nach einem PulseAudio-Neustart verbindet sich der Router erneut. Der
Mikrofon-Nudge bleibt einmal pro neuem Chromium-Aufnahmestream erhalten.
Ein separater Supervisor-Dienst `audio-router` entfällt; Router-Fehler stehen
im Log von `bridge-bot`.

Langsame Bereitschafts- und Auto-Accept-Abfragen überlappen sich nicht mehr.
Der Bot merkt sich höchstens 256 angenommene Call-IDs und 100 Kanal-Polls;
abgelaufene Polls werden auch ohne neue Nachrichten regelmäßig entfernt.
Die Mumble-Sendewarteschlange ist auf 128 Nachrichten beziehungsweise 256 KiB
begrenzt. Bei Überlast verbindet sich der Befehls-Bot neu, statt unbegrenzt
Nachrichten zu sammeln. Noch nicht gesendete Nachrichten werden dabei verworfen.

Regressionstests: `npm test`. Für den Audio-Router zusätzlich nach einem
Image-Build `bash tests/audio-routing/run.sh` ausführen. Der Test verwendet
einen isolierten Container ohne Netzwerk und ohne persistentes Profil und
prüft Routing, Mikrofon-Nudge, Gerätereparatur und PulseAudio-Neustart.
Der Dreiton-Test misst in jedem Mikrofon die beiden Gegenstellen und den
Ausschluss der eigenen Wiedergabe. Mit einem TeamSpeak-fähigen Image prüft
`bash tests/voice-backends/run.sh` den Compose- und Supervisor-Start für
TeamSpeak, Mumble (GUI und nativ) und den kombinierten Betrieb.
Mit `BRIDGE_TEST_IMAGE` lässt sich ein anderes kompatibles Bridge-Image wählen.

Nach dem Aktualisieren der Dateien ist ein Image-Neubau erforderlich:

```bash
docker compose down
docker compose build --pull --no-cache
docker compose up -d
docker compose logs -f bridge
```

Das benannte `/data`-Volume bleibt dabei erhalten. Nicht `docker compose down -v`
verwenden, wenn die bestehende WhatsApp-Sitzung erhalten bleiben soll.

Anschließend prüfen:

```bash
docker compose exec bridge supervisorctl status
```

`bridge-bot`, `teamspeak` und `pulseaudio` sollten nach einigen Sekunden jeweils
`RUNNING` anzeigen.
