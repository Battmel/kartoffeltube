# Kartoffeltube

Gemeinsam YouTube und TikTok schauen, mit Webcams, Chat und Nicht-Lachen-Challenge.
Statische Webseite ohne eigenen Server und ohne Build-Schritt.

## Kostenlos online stellen

Kamera und Mikrofon brauchen eine `https`-Adresse. Alle drei Wege liefern sie automatisch.

### GitHub Pages
1. Auf github.com kostenlos anmelden und oben rechts **+ → New repository** wählen. Name z. B. `kartoffeltube`, Sichtbarkeit **Public**.
2. Im neuen Repository **uploading an existing file** anklicken und den **Inhalt** dieses Ordners hineinziehen (`index.html`, `favicon.svg`, `css`, `js`). `index.html` muss ganz oben liegen. Dann **Commit changes**.
3. **Settings → Pages** öffnen, bei *Branch* `main` und `/ (root)` wählen, **Save**.
4. Nach ein bis zwei Minuten läuft die Seite unter `https://DEINNAME.github.io/kartoffeltube/`.

### Vercel
Das GitHub-Repository auf vercel.com über **Add New → Project** importieren, Framework **Other**, **Deploy**.

### Firebase Hosting
Mit installiertem Node.js: `npm install -g firebase-tools`, `firebase login`, `firebase init hosting`
(diesen Ordner als *public directory* angeben, `index.html` **nicht** überschreiben), `firebase deploy`.

## Benutzen
1. Seite öffnen, Namen eingeben, **Raum erstellen**. Du bist der Host.
2. **Einladen** kopiert den Link (`?room=XYZ`), den du deinen Freunden schickst.
3. Link oben einfügen, dann **Abspielen** oder **Zur Liste**.
4. **Challenge** öffnen, Modus, Herzen und Empfindlichkeit einstellen, Lacherkennung testen, starten.

Der Tab des Hosts muss offen bleiben. Fällt der Host aus, erscheint bei den anderen
**Raum als Host übernehmen**. Spielstand und Video bleiben dabei erhalten.

## OBS
In den Einstellungen **OBS-Link kopieren** und als Browser-Quelle mit 1920 × 1080 einfügen.
Mit `&chat=1` am Ende wird auch der Chat gezeigt. Die Quelle gibt auch deine eigene Stimme wieder:
Nimmt OBS dein Mikrofon schon direkt auf, schalte eines von beiden stumm.
Alternativ blendet der Monitor-Knopf oben rechts den Streamer-Modus im normalen Fenster ein.

## Gut zu wissen
- **Verbindung klappt bei jemandem nicht:** In strengen Netzen (Mobilfunk, Uni, Firma) scheitert P2P manchmal. Dann hilft ein TURN-Zugang, einzutragen in `js/config.js`.
- **Video lässt sich nicht abspielen:** Manche Kanäle verbieten das Einbetten. TikTok begrenzt außerdem Abrufe pro Webadresse, besonders bei `localhost`.
- **Kopfhörer tragen**, sonst hören alle das Video doppelt.
- **Upload:** Jede Webcam wird an jeden Mitspieler einzeln gesendet. Bei 6 Personen sind das 5 Sendungen gleichzeitig.
- **Datenschutz:** Die Lacherkennung läuft nur im eigenen Browser. Bei P2P sehen die Teilnehmer technisch die IP-Adressen der anderen, also teile den Raum-Link nicht öffentlich im Stream.
- **Externe Dienste:** PeerJS (Vermittlung), jsDelivr und Google (Programmteile und KI-Modell), YouTube und TikTok.

## Lokal testen
Im Ordner `py -m http.server 8340` starten und `http://localhost:8340` öffnen. Ein Doppelklick auf `index.html` reicht nicht.
