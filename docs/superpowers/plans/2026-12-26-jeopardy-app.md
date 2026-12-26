# Jeopardy-App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Windows-Programm, mit dem ein Host eigene Jeopardy-Spiele anlegt und sie per HDMI auf dem Fernseher spielt.

**Architecture:** Die Spielregeln sind reine Funktionen ohne Electron (`src/shared`). Der Hauptprozess hält den Spielstand, speichert ihn nach jedem Schritt und schickt zwei Ansichten hinaus: eine vollständige an das Host-Fenster, eine gefilterte an das Fernseh-Fenster. Das Fernseh-Fenster bekommt eine Lösung erst, wenn sie freigegeben ist, und kann sie deshalb nicht versehentlich zeigen.

**Tech Stack:** Electron 45.8.2, JavaScript als ES-Module ohne Framework und ohne Bundler, fflate 0.8.4 (ZIP), electron-builder 26.18.0, Tests mit `node:test` und playwright-core 1.66.1, GitHub Actions.

**Spec:** [`docs/superpowers/specs/2026-12-26-jeopardy-app-design.md`](../specs/2026-12-26-jeopardy-app-design.md)

## Global Constraints

- Windows 10 und 11, 64 Bit. Eine einzelne portable `Jeopardy.exe`, nicht signiert.
- Kein Netzwerkzugriff zur Laufzeit. Schriften liegen im Paket. `spellcheck: false` in jedem Fenster, weil Chromium sonst Wörterbücher lädt.
- Oberfläche und Fehlermeldungen auf Deutsch. Kein Originallogo, keine Originalmusik.
- Werte: Runde 1 `100, 200, 300, 400, 500`, Runde 2 `200, 400, 600, 800, 1000`. Immer 5 Felder pro Kategorie, 3 bis 6 Kategorien, 1 oder 2 Runden, 2 bis 6 Spieler.
- Bilder: `jpg jpeg png webp gif`. Töne: `mp3 wav ogg m4a`.
- Jedes Fenster mit `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Nutzertexte nur über `textContent` ins Dokument.
- In `main.js` kein `await app.whenReady()` auf oberster Ebene, sondern `.then(...)`. Sonst hängt der Start unter Playwright.
- Laufzeit-Schalter nur für Tests: `JEOPARDY_DATA_DIR` (Datenordner), `JEOPARDY_FAKE_TV=1` (täuscht einen zweiten Bildschirm vor), `JEOPARDY_SMOKE=<Datei>` (nach dem Laden `ok` hineinschreiben und beenden).
- Commits direkt auf `main`, kein Pull Request. Das Repo ist öffentlich: keine privaten Daten in Commits.

## Review Focus

1. **Doppelklick auf „Richtig“:** Die Punkte zählen genau einmal. (Task 2)
2. **HDMI-Kabel wird gezogen:** Das Fernseh-Fenster darf nicht auf den Laptop springen und die Steuerung verdecken. (Task 7)
3. **Bild lässt sich nicht anzeigen,** etwa ein iPhone-Foto im HEIC-Format, das in `.jpg` umbenannt wurde: Der Editor sagt es beim Einfügen, nicht erst am Spielabend. (Task 8)
4. **Beschädigte Spieldatei nach Stromausfall:** Die App startet, nutzt die letzte Sicherung und zeigt alle anderen Spiele. (Task 5)
5. **Sehr lange Aufgaben und Namen:** Auf dem Fernseher wird nichts abgeschnitten. (Task 9)

## Dateien

```
src/shared/game.js        Aufbau eines Spiels, Vollständigkeit, Einsatz-Felder
src/shared/engine.js      Spielregeln: Zustand + Aktion -> neuer Zustand
src/shared/views.js       Was Fernseher und Host jeweils sehen dürfen
src/main/session.js       Laufendes Spiel mit Rückgängig
src/main/store.js         Spiele, Medien und Spielstände auf der Festplatte
src/main/archive.js       Export und Import als .jeopardy-Datei
src/main/displays.js      Bildschirmwahl und Fernseh-Fenster
src/main/protocol.js      app://ui/... und app://media/<gameId>/<name>
src/main/ipc.js           Brücke zwischen Oberfläche und Hauptprozess
src/main/main.js          Programmstart
src/preload/host.cjs, tv.cjs
src/ui/host.html, tv.html, theme.css
src/ui/lib/dom.js         kleine Hilfen zum Bauen von Elementen, Dialoge
src/ui/host/              app.js, home.js, editor.js, setup.js, play.js
src/ui/tv/                app.js, render.js (auch für die Vorschau im Editor)
tests/unit/*.test.js, tests/e2e/*.test.js, tests/e2e/helpers.js, tests/fixtures/
.github/workflows/build.yml, electron-builder.yml, README.md
```

---

### Task 1: Projekt und Spielmodell

**Files:** Create `package.json`, `.gitignore`, `src/shared/game.js`, `tests/unit/game.test.js`

**Interfaces — Produces:**

```js
// Clue:  { text, answer, image: string|null, audio: string|null, wager: boolean }
// Game:  { version: 1, id, title, updatedAt,
//          settings: { rounds: 1|2, categories: 3..6, finale: boolean, wagerMode: 'random'|'manual' },
//          rounds: [2 x { categories: [6 x { name, clues: [5 x Clue] }] }],   // immer volle Größe
//          finale: { category, clue: Clue, music: string|null } }
// Ref:   { round: 0|1, cat: 0..5, row: 0..4 }
export const VALUES, WAGERS_PER_ROUND        // [[100..500],[200..1000]], [1, 2]
export function createGame(id, title): Game  // 2 Runden, 6 Kategorien, Finale, 'random'
export function clueAt(game, ref): Clue
export function isFilled(clue): boolean
export function progress(game): { filled, total }
export function missing(game): string[]      // deutsche Hinweise für den Start
export function isPlayable(game): boolean    // mindestens ein sichtbares Feld ausgefüllt
export function finaleReady(game): boolean
export function toggleWager(game, ref): Game
export function mediaNames(game): string[]
export function normalizeGame(raw): Game     // ergänzt Lücken, wirft bei fremden Daten
```

- [ ] **Step 1: Tests schreiben**
  - `progress(createGame('a','T'))` ist `{ filled: 0, total: 61 }`; mit 1 Runde, 4 Kategorien, ohne Finale ist `total` 20.
  - `isFilled`: nur Lösung → `false`; nur Text → `false`; Lösung + Ton → `true`; Leerzeichen zählen als leer.
  - Verkleinern auf 3 Kategorien und zurück auf 6 erhält den Inhalt der Kategorie 5; ausgeblendete Felder zählen nicht in `progress`.
  - `missing` enthält `'Runde 1, MUSIK 300: Lösung fehlt'`, `'Runde 1: Kategorie 3 hat keinen Namen'`, `'Finale: Kategorie fehlt'` und bei `manual` ohne gesetzte Felder `'Runde 2: 0 von 2 Einsatz-Feldern festgelegt'`. Eine reine Hintergrundmusik macht das Finale nicht vollständig.
  - `toggleWager`: In Runde 1 wandert die Markierung zum neuen Feld. In Runde 2 bleiben zwei möglich; ein zweites in derselben Kategorie ersetzt das dortige; ein drittes in einer weiteren Kategorie wirft `'In Runde 2 gibt es höchstens zwei Einsatz-Felder.'`. Erneutes Umschalten entfernt die Markierung.
  - `normalizeGame({})` und `normalizeGame(null)` werfen `'Das ist kein gültiges Jeopardy-Spiel.'`; ein Spiel ohne `finale.music` bekommt `null`.
- [ ] **Step 2:** `npm run test:unit` → FAIL, Modul fehlt. (`"test:unit": "node --test \"tests/unit/*.test.js\""`, damit es auch unter Windows läuft)
- [ ] **Step 3:** `src/shared/game.js` umsetzen. Alle Funktionen verändern ihre Eingaben nicht.
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** Commit `Spielmodell anlegen`

### Task 2: Regeln für die Runden

**Files:** Create `src/shared/engine.js`, `tests/unit/engine-rounds.test.js`

**Interfaces — Consumes:** Task 1. **Produces:**

```js
// State: { phase, round, players: [{ name, score }], chooser, tieOrder: number[],
//          used: boolean[2][6][5], wagers: Ref[],
//          current: null | { cat, row, isWager, player: number|null, stake: number|null, failed: number[] },
//          finale: null | { order: number[], results: [{ player, amount, correct }] } }
// phase: 'board' | 'wagerIntro' | 'clue' | 'solution' | 'roundEnd'
//      | 'finaleCategory' | 'finaleClue' | 'finaleReveal' | 'ranking'
export class RuleError extends Error {}
export function createState(game, names, rng = Math.random): State
export function reduce(game, state, action): State   // wirft RuleError bei unerlaubter Aktion
export function stakeLimits(state): { min, max }
export function canAnswer(state): number[]           // Spieler, die jetzt antworten dürfen
```

Aktionen: `OPEN {cat,row}`, `STAKE {amount}`, `JUDGE {player,correct}`, `NOBODY`, `CONTINUE`, `END_ROUND`, `NEXT_ROUND`, `SET_SCORE {player,score}`, `SET_CHOOSER {player}`.

Aller Zufall fällt in `createState`: Startspieler, `tieOrder` (gemischte Reihenfolge für Gleichstände) und Einsatz-Felder. `reduce` ist damit wiederholbar, darauf baut Rückgängig auf.

- [ ] **Step 1: Tests schreiben**
  - Namen: 1 oder 7 Spieler → `'Es braucht 2 bis 6 Spieler.'`; doppelte oder leere Namen → RuleError.
  - Richtig bei 300: +300, `chooser` ist dieser Spieler, Phase `solution`; `CONTINUE` → `board`, Feld benutzt.
  - Falsch: −300, Spieler fehlt in `canAnswer`, Phase bleibt `clue`. Haben alle falsch geantwortet → `solution`, `chooser` unverändert.
  - `NOBODY` → `solution`, keine weitere Punkteänderung.
  - **Review Focus 1:** zweites `JUDGE` nach „Richtig“ wirft RuleError, der Punktestand bleibt gleich.
  - Einsatz-Feld: `OPEN` → `wagerIntro` mit `player = chooser`. Grenzen: Stand 300 in Runde 1 → max 500; Stand 1400 → max 1400; Stand −200 in Runde 2 → max 1000. `STAKE 501` bei max 500, `-1` und `2.5` werfen. Falsch zieht den Einsatz ab und führt direkt zu `solution`.
  - Ein anderer Spieler darf bei einem Einsatz-Feld nicht antworten. `SET_CHOOSER` in `wagerIntro` ändert, wer spielt.
  - Zufällige Einsatz-Felder: über 200 Startwerte immer 1 in Runde 1 und 2 in Runde 2, in verschiedenen Kategorien, nur sichtbar und ausgefüllt. Gibt es weniger geeignete Kategorien, dann entsprechend weniger. Bei `manual` entfallen unausgefüllte und ausgeblendete.
  - Leere Felder sind von Anfang an `used`; eine Runde ganz ohne Felder wird übersprungen.
  - Letztes Feld gespielt + `CONTINUE` → `roundEnd`. `END_ROUND` geht nur aus `board`.
  - `NEXT_ROUND` → Runde 2, `chooser` hat die wenigsten Punkte, Gleichstand nach `tieOrder`.
  - `SET_SCORE` geht in jeder Phase, nur ganze Zahlen.
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** Umsetzen. `NEXT_ROUND` nach der letzten Runde führt hier noch zu `ranking`.
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** Commit `Spielregeln für die Runden`

### Task 3: Finale und Rangliste

**Files:** Modify `src/shared/engine.js`; Create `tests/unit/engine-finale.test.js`

**Interfaces — Produces:** Aktionen `SHOW_FINALE_CLUE`, `START_REVEAL`, `FINALE_JUDGE {amount,correct}`; `export function ranking(state): [{ name, score, place }]`; `stakeLimits` gilt auch in `finaleReveal` für den Spieler, der dran ist.

- [ ] **Step 1: Tests schreiben**
  - `NEXT_ROUND` nach der letzten Runde → `finaleCategory`, wenn `finaleReady` und jemand mehr als 0 Punkte hat, sonst `ranking`.
  - Stände 500, −100, 0, 200 → `finale.order` ist Spieler 3, dann Spieler 0. Die anderen spielen nicht mit.
  - `SET_SCORE` während `finaleCategory` berechnet `order` neu, danach nicht mehr.
  - `FINALE_JUDGE` addiert oder zieht ab, erlaubt 0 bis zum eigenen Stand und führt nach dem letzten Spieler zu `ranking`.
  - `ranking` bei 700, 700, 100 → Plätze 1, 1, 3.
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** Umsetzen
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** Commit `Finale und Rangliste`

### Task 4: Getrennte Ansichten für Fernseher und Host

**Files:** Create `src/shared/views.js`, `tests/unit/views.test.js`

**Interfaces — Produces:**

```js
export function tvView(game, state): TvView
// immer: { phase, round, players: [{ name, score, chooser: boolean }] }
// board:            + categories: [{ name, cells: [{ value, open }] }]
// wagerIntro:       + category, playerName
// clue | solution:  + category, value, text, image, hasAudio, answer   // answer nur bei solution, sonst null
// finaleCategory:   + category
// finaleClue | finaleReveal: + category, text, image, hasAudio, results: [{ name, amount, correct }]
// ranking:          + ranking, answer: string|null                      // answer nur, wenn ein Finale lief
export function hostView(game, state): HostView
// alles aus tvView, dazu: answer, audio, music, wagers: Ref[], canAnswer, stakeLimits, finalePlayer: number|null
```

Unbenannte Kategorien heißen `Kategorie 3`. Bilder und Töne sind fertige Adressen `app://media/<gameId>/<name>`.

- [ ] **Step 1: Tests schreiben**
  - Ein komplettes Spiel durchspielen, jede Lösung heißt eindeutig `GEHEIM-<ref>`. In jeder Phase außer `solution` und `ranking` enthält `JSON.stringify(tvView(...))` kein `GEHEIM`; in `solution` nur die des offenen Feldes.
  - `tvView` enthält in keiner Phase den Schlüssel `wagers`; auf dem Brett ist ein Einsatz-Feld nicht von anderen unterscheidbar.
  - `hostView` enthält die Lösung schon in `clue`.
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** Umsetzen. `tvView` baut das Objekt aus einzelnen Feldern auf und kopiert nie ganze Teile von `game` oder `state`.
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** Commit `Ansichten für Fernseher und Host`

### Task 5: Speichern, Spielstand, Rückgängig

**Files:** Create `src/main/session.js`, `src/main/store.js`, `tests/unit/session.test.js`, `tests/unit/store.test.js`

**Interfaces — Produces:**

```js
export class GameSession {
  static start(game, names, rng?): GameSession     // merkt sich eine Kopie des Spiels
  static fromJSON(data): GameSession
  toJSON(): { version: 1, game, initial, actions }
  get game(); get state(); get canUndo(): boolean
  dispatch(action): void                            // RuleError lässt alles unverändert
  undo(): void
}
export class GameStore {
  constructor(dir)                                  // dir/<id>/spiel.json, sitzung.json, medien/
  list(): Promise<[{ id, title, filled, total, hasSession, updatedAt, broken }]>
  create(title): Promise<Game>
  load(id): Promise<Game>; save(game): Promise<void>
  copy(id): Promise<Game>                           // Titel + ' (Kopie)', ohne Spielstand
  remove(id): Promise<void>
  addMedia(id, sourcePath): Promise<string>         // neuer Name <uuid>.<endung>
  mediaPath(id, name): string                       // wirft bei allem außer <uuid>.<erlaubte endung>
  saveSession(id, session); loadSession(id): Promise<GameSession|null>; removeSession(id)
  cleanMedia(id): Promise<void>                     // löscht, was weder Spiel noch Spielstand braucht
}
```

- [ ] **Step 1: Tests schreiben**
  - Nach 5 Aktionen fünfmal `undo` ergibt genau den Anfangszustand, `canUndo` ist dann `false`.
  - Speichern und Laden mitten im Spiel ergibt denselben `state`; danach funktioniert `undo` weiter.
  - Eine Änderung am Spiel nach dem Start verändert `session.game` nicht.
  - Eine nicht mehr abspielbare Aktion in `sitzung.json`: Laden behält alle davor.
  - `cleanMedia` behält ein im Editor ersetztes Bild, solange der Spielstand es braucht, und löscht es nach `removeSession`.
  - Zwei `save` ohne Warten hintereinander: Der zweite Stand gewinnt, die Datei ist gültig.
  - **Review Focus 4:** `spiel.json` mit halbem Inhalt → `load` liefert `spiel.json.bak`. Sind beide kaputt, zeigt `list` den Eintrag mit `broken: true` und alle anderen normal.
  - `mediaPath(id, '../../x.png')` und fremde ids werfen. `addMedia` mit `.exe` wirft `'Dieses Dateiformat wird nicht unterstützt.'`.
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** Umsetzen. Schreiben: temporäre Datei, alte Datei nach `.bak` kopieren, umbenennen; bei `EPERM`/`EBUSY` bis zu 5 Versuche mit kurzer Pause (Virenscanner unter Windows). Schreibvorgänge pro Datei nacheinander.
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** Commit `Spiele und Spielstände speichern`

### Task 6: Export und Import

**Files:** Create `src/main/archive.js`, `tests/unit/archive.test.js`

**Interfaces — Consumes:** `GameStore`, `normalizeGame`, `mediaNames`. **Produces:** `exportGame(store, id, targetPath): Promise<void>`, `importGame(store, sourcePath): Promise<string>` (neue id). Format: ZIP mit `spiel.json` und `medien/<name>`, Endung `.jeopardy`.

- [ ] **Step 1: Tests schreiben**
  - Export und Import mit Bild, Ton und Finalmusik: gleicher Inhalt, neue id, neue Mediennamen, bytegleiche Dateien.
  - Nicht mehr verwendete Medien und Spielstände sind nicht im Export.
  - Keine ZIP-Datei, ZIP ohne `spiel.json`, fremdes JSON → `'Das ist kein gültiges Jeopardy-Spiel.'`, und es bleibt kein halber Ordner zurück.
  - Ein Eintrag `medien/../../boese.png` wird nicht geschrieben. Mehr als 1 GB entpackt → Fehler vor dem Entpacken (`originalSize` im Filter von fflate).
  - Fehlt ein Bild im Archiv, wird importiert und das Feld verliert nur das Bild.
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** Umsetzen
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** Commit `Spiele exportieren und importieren`

### Task 7: Programmfenster und Bildschirme

**Files:** Create `src/main/{main,ipc,protocol,displays}.js`, `src/preload/{host,tv}.cjs`, `src/ui/{host,tv}.html`, `src/ui/host/app.js`, `src/ui/tv/app.js` (beide zunächst nur leere Fläche), `tests/unit/displays.test.js`, `tests/e2e/helpers.js`, `tests/e2e/windows.test.js`

**Interfaces — Produces:**

```js
// displays.js
export function pickDisplay(displays, hostDisplayId): { mode: 'single' } | { mode: 'auto', id } | { mode: 'choose', ids }
// preload host: window.api
games: { list, create, load, save, copy, remove, export, import }   // export/import öffnen den Dateidialog
media: { pick(gameId, 'image'|'audio'): Promise<string|null> }
play:  { start(gameId, names), resume(gameId), dispatch(action), undo(), leave() }  // Antwort { ok: true } | { ok: false, message }
tv:    { open(displayId?), openAsWindow(), close() }
onPlay(cb)      // { view: HostView, canUndo } nach jedem Schritt
onDisplays(cb)  // { count, tvOpen, choices: [{ id, label }] } sofort und bei jeder Änderung
onBeforeClose(cb) // cb liefert ein Promise, das Fenster schließt erst danach (höchstens 2 s)
// preload tv: window.tv.onView(cb)
// helpers.js
export async function launchApp({ dataDir?, fakeTv? }): Promise<{ app, host, tv(): Promise<Page>, dataDir, close() }>
```

- [ ] **Step 1: Tests schreiben**
  - `pickDisplay`: 1 Bildschirm → `single`; 2 → `auto` mit dem anderen; 3 → `choose` mit den beiden anderen.
  - e2e: Start öffnet genau ein Fenster. `play.start` mit `fakeTv` öffnet das Fernseh-Fenster auf dem zweiten Bildschirm.
  - **Review Focus 2:** Verschwindet der zweite Bildschirm (`screen` meldet `display-removed`), ist das Fernseh-Fenster zu, `onDisplays` meldet `{ count: 1, tvOpen: false }`, das Spiel läuft weiter. Nach dem Wiederanschließen und `tv.open()` zeigt es den aktuellen Stand.
  - Schließen des Host-Fensters beendet auch das Fernseh-Fenster. Ein zweiter Programmstart holt das vorhandene Fenster nach vorn.
  - `app://media/...` beantwortet `Range`-Anfragen mit 206, damit ein Ton wiederholt werden kann. `app://media/x/../../` → 404.
  - Navigation zu `https://example.com` und `window.open` sind blockiert.
- [ ] **Step 2:** `npm run test:unit` und `npm run test:e2e` → FAIL. (`test:e2e` unter Linux mit `xvfb-run -a`, Start mit `--no-sandbox`, `NODE_OPTIONS` aus der Umgebung entfernen)
- [ ] **Step 3:** Umsetzen. Datenordner ist `app.getPath('userData')/spiele`. `play.dispatch` speichert zuerst und schickt danach `hostView` und `tvView`. `play.leave` löscht den Spielstand nur in Phase `ranking`.
- [ ] **Step 4:** Beide Testläufe → PASS
- [ ] **Step 5:** Commit `Fenster für Laptop und Fernseher`

### Task 8: Startseite und Editor

**Files:** Create `src/ui/theme.css`, `src/ui/lib/dom.js`, `src/ui/host/home.js`, `src/ui/host/editor.js`, `src/ui/tv/render.js`, `tests/e2e/editor.test.js`, `tests/fixtures/{bild.png,ton.wav,kaputt.jpg}`; Modify `src/ui/host/app.js`

**Interfaces — Produces:** `renderTv(root: HTMLElement, view: TvView): void`; `dialog({ title, body, actions })` und `confirmDialog(text, okLabel): Promise<boolean>` in `dom.js`; Ansichten als `showHome(root, nav)`, `showEditor(root, nav, gameId)`.

Vor der Gestaltung den Skill `frontend-design:frontend-design` laden. Vorgabe: blaues Brett, goldene Zahlen, weiße Schrift, angelehnt an die Sendung. Host-Fenster ab 1280 × 720 nutzbar.

- [ ] **Step 1: Tests schreiben**
  - Leere Startseite erklärt, wie man das erste Spiel anlegt. Anlegen, umbenennen, kopieren, löschen mit Rückfrage.
  - Feld mit Text, Lösung, Bild und Ton ausfüllen, App neu starten: alles ist da, die Startseite zeigt `1 von 61 ausgefüllt`.
  - Tippen und das Fenster sofort schließen: Der Text ist beim nächsten Start da.
  - Auf 1 Runde, 4 Kategorien, ohne Finale stellen: Reiter „Runde 2“ und „Finale“ verschwinden, Anzeige `von 20`. Zurückstellen bringt die Einträge wieder.
  - **Review Focus 3:** `kaputt.jpg` einfügen → `Das Bild lässt sich nicht anzeigen. Speichere es als JPG oder PNG und versuche es noch mal.`, das Feld bleibt ohne Bild. Entsprechend für Töne.
  - Vorschau zeigt Aufgabe und Bild. Einsatz-Feld lässt sich nur bei „selbst festlegen“ markieren.
  - Finale: Aufgabe mit Ton und davon getrennte Hintergrundmusik.
  - Kaputtes Spiel auf der Startseite: Hinweis und Löschen, kein Bearbeiten.
- [ ] **Step 2:** `npm run test:e2e` → FAIL
- [ ] **Step 3:** Umsetzen. Speichern 400 ms nach der letzten Eingabe, sofort beim Verlassen und bei `onBeforeClose`. Schlägt es fehl, bleibt eine sichtbare Meldung stehen. `cleanMedia` läuft beim Verlassen des Editors.
- [ ] **Step 4:** `npm run test:e2e` → PASS. Screenshots von Startseite und Editor bei 1280 × 720 und 1920 × 1080 ansehen und Fehler beheben.
- [ ] **Step 5:** Commit `Startseite und Editor`

### Task 9: Spielansichten

**Files:** Create `src/ui/host/setup.js`, `src/ui/host/play.js`, `tests/e2e/play.test.js`, `tests/e2e/tv-layout.test.js`; Modify `src/ui/tv/{render,app}.js`, `src/ui/host/app.js`, `src/ui/theme.css`

**Interfaces — Consumes:** `window.api`, `renderTv`, `HostView`, `TvView`.

- [ ] **Step 1: Tests schreiben**
  - Vorbereitung: 2 bis 6 Namen eingeben, Liste aus `missing` sehen, trotzdem starten. Ohne ein einziges ausgefülltes Feld ist Starten gesperrt, mit Begründung.
  - Volles Spiel mit 2 Runden, 3 Einsatz-Feldern und Finale nur über Klicks durchspielen; die Endstände stimmen mit vorher ausgerechneten Zahlen überein. Danach dasselbe klein: 1 Runde, 4 Kategorien, ohne Finale.
  - Während `clue` steht die Lösung im Host-Fenster und nirgends im Fernseh-Fenster.
  - Nur ein Bildschirm: Lösung und Einsatz-Markierungen sind im Host-Fenster nicht im sichtbaren Text, bis „Lösung zeigen“ geklickt wird; beim nächsten Feld ist wieder verdeckt. Verschwindet der zweite Bildschirm mitten im Feld, wird sofort verdeckt. Der Hinweis nennt `Windows-Taste + P` und `Erweitern`.
  - Rückgängig, Punktestand ändern, anderen Spieler wählen lassen, Runde vorzeitig beenden (mit Rückfrage).
  - App mitten im Feld schließen, neu öffnen, „Weiterspielen“: gleicher Stand. „Neu starten“ fragt vorher nach.
  - Ton: startet nicht von selbst, Abspielen, Pause, Wiederholen; stoppt beim Verlassen des Feldes.
  - **Review Focus 5:** Aufgabe mit 600 Zeichen plus Bild, Kategorie `Donaudampfschifffahrtsgesellschaften`, 6 Spieler mit 20-Zeichen-Namen und Stand −12800, bei 1280 × 720 und 1920 × 1080 und 3840 × 2160: kein Element ragt heraus (`scrollWidth <= clientWidth`, `scrollHeight <= clientHeight`), nichts überlappt.
- [ ] **Step 2:** `npm run test:e2e` → FAIL
- [ ] **Step 3:** Umsetzen. Töne spielt das Host-Fenster ab, damit sie auch ohne Fernseh-Fenster laufen. Eine Aufgabe nur aus Ton zeigt auf dem Fernseher Kategorie und Notensymbol. Tasten: `1`–`6` Spieler, `R` richtig, `F` falsch, `K` keiner, `Strg+Z` rückgängig; nicht, während in ein Feld getippt wird.
- [ ] **Step 4:** `npm run test:unit` und `npm run test:e2e` → PASS. Screenshots jeder Fernseh-Phase bei 1920 × 1080 ansehen und Fehler beheben.
- [ ] **Step 5:** Commit `Spielansichten für Host und Fernseher`

### Task 10: `Jeopardy.exe`, GitHub und Anleitung

**Files:** Create `electron-builder.yml`, `build/icon.png`, `.github/workflows/build.yml`; Modify `README.md`, `package.json`, `src/main/main.js` (`JEOPARDY_SMOKE`)

**Interfaces — Produces:** fester Download `https://github.com/Liki924/jeopardy-app/releases/latest/download/Jeopardy.exe`

- [ ] **Step 1:** `electron-builder.yml`: Ziel `portable`, `x64`, `artifactName: Jeopardy.exe`, nur `src/` und Laufzeit-Abhängigkeiten im Paket. Eigenes Icon, 512 × 512, ohne Bezug zum Originallogo.
- [ ] **Step 2:** Workflow auf `windows-latest` bei jedem Push auf `main`: `npm ci`, Unit-Tests, e2e-Tests, `.exe` bauen. Danach `Jeopardy.exe` selbst mit `JEOPARDY_SMOKE` starten; steht nach 90 Sekunden nicht `ok` in der Datei, schlägt der Lauf fehl.
- [ ] **Step 3:** Sind alle Schritte grün und gibt es für die Version aus `package.json` noch kein Release, legt der Workflow `v<version>` mit `Jeopardy.exe` an (`gh release create`, `permissions: contents: write`).
- [ ] **Step 4:** `README.md` auf Deutsch für den Bruder: Download-Link, Windows-Warnung (`Weitere Informationen` → `Trotzdem ausführen`), HDMI und `Windows-Taste + P` → `Erweitern`, erstes Spiel anlegen, Spiel als Datei weitergeben, und eine kurze Probe vor dem Spielabend: Brett auf dem Fernseher, Ton aus dem Fernseher.
- [ ] **Step 5:** Commit `Windows-Programm bauen und veröffentlichen`, push, Lauf mit `gh run watch` verfolgen → grün. Der Download-Link liefert Status 200 und eine Datei mit mehr als 50 MB.

## Was danach nur am echten Gerät geht

Vollbild auf dem Fernseher und Ton über HDMI prüft der Bruder einmal auf seinem Windows-Laptop, nach der Probe in der README.
