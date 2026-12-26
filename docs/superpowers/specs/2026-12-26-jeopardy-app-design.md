# Jeopardy-App für Windows: Entwurf

Stand: 26.12.2026. Freigegeben am 26.12.2026.

Mit **(Vorschlag)** markierte Punkte hat der Auftraggeber nicht selbst festgelegt. Sie sind Entscheidungen aus dem Entwurf und können geändert werden.

## Worum es geht

Ein paar Freunde sitzen zusammen im Wohnzimmer und spielen die Fernsehsendung „Jeopardy“ nach. Eine Person ist Host und hat die Fragen vorher selbst eingetragen. Ihr Laptop hängt per HDMI am Fernseher, sie sitzt beim Fernseher, die Spieler auf der Couch.

Die App ist für den Bruder des Auftraggebers gedacht. Er nutzt Windows, der Auftraggeber selbst hat einen Mac.

Die App ersetzt Spielbrett, Punktetafel und Karteikarten. Moderieren und Entscheiden bleibt beim Host.

## Ziele

- Der Ablauf fühlt sich an wie in der Sendung.
- Der Host trägt Fragen selbst ein, mit Text, Bild und Ton.
- Am Spielabend reicht: Kabel anschließen, App starten, spielen.
- Der Host kann jeden Fehlklick sofort korrigieren.

## Was nicht dazugehört

- Buzzern über Handy oder Hardware. Der Host wählt aus, wer zuerst dran war.
- Spielen über das Internet.
- Mitgelieferte oder automatisch erzeugte Fragen.
- Videos auf Feldern. Bilder oder Töne zur Lösung.
- Originallogo und Originalmusik der Sendung.
- Ein automatischer Countdown. Wie lange jemand Zeit hat, entscheidet der Host. **(Vorschlag)**

## Was auf keinen Fall passieren darf

- Eine Lösung ist auf dem Fernseher zu sehen, bevor der Host sie freigibt.
- Eingetragene Fragen oder ein laufender Spielstand gehen verloren.
- Der Host muss während des Spiels Fenster schieben oder Punkte im Kopf rechnen.

## Rahmenbedingungen

- Windows 10 und 11, 64 Bit. Läuft ohne Internet und ohne Installation weiterer Programme.
- Oberfläche auf Deutsch.
- Das Programm ist nicht signiert. Windows warnt beim ersten Start vor einem unbekannten Herausgeber.
- Code, Entwurf und fertige `.exe` liegen in einem GitHub-Repository. GitHub soll die `.exe` auf einem Windows-Rechner bauen und dort prüfen, ob sie startet.
- Entwickelt und getestet wird sonst auf Linux. Vollbild auf dem Fernseher und Ton über HDMI müssen einmal auf dem Windows-Laptop des Bruders geprüft werden, weil der Auftraggeber das am Mac nicht kann.

## Ansätze

| Ansatz | Dafür | Dagegen |
|---|---|---|
| **Windows-Programm mit Electron (gewählt)** | Startet per Doppelklick, setzt das Brett selbst auf den Fernseher, speichert Bilder und Töne als normale Dateien | Grob 100 MB oder mehr, Warnung beim ersten Start |
| Einzelne HTML-Datei im Browser | Klein, keine Warnung | Brett jedes Mal von Hand auf den Fernseher ziehen, Speichern umständlich |
| Klassische Windows-App in C# | Kleiner | Oberfläche auf Linux nicht testbar |

Der Auftraggeber hat das Windows-Programm gewählt, damit am Spielabend möglichst wenig einzurichten ist.

## Spielregeln

### Aufbau

- Ein Spiel hat ein oder zwei Runden, 3 bis 6 Kategorien pro Runde und wahlweise ein Finale. Beide Runden haben gleich viele Kategorien. Voreingestellt sind zwei Runden, 6 Kategorien und Finale.
- Jede Kategorie hat immer 5 Felder. Runde 1: 100 bis 500. Runde 2: 200 bis 1000 in Zweihunderterschritten. Die Werte sind fest. **(Vorschlag)**
- 2 bis 6 Spieler oder Teams. Die Namen werden vor dem Start eingegeben, alle beginnen bei 0.

### Ein normales Feld

1. Der Host klickt das Feld auf dem Laptop an. Der Fernseher zeigt Text und Bild. Ton startet erst, wenn der Host auf Abspielen klickt; er kann ihn anhalten und wiederholen.
2. Der Host liest vor, die Spieler rufen oder klopfen, der Host wählt den Ersten aus.
3. **Richtig:** Der Feldwert wird addiert. Der Fernseher zeigt die Lösung. Mit „Weiter“ geht es zurück zum Brett.
4. **Falsch:** Der Feldwert wird abgezogen. Die anderen dürfen noch antworten, dieser Spieler bei diesem Feld nicht mehr. Haben alle falsch geantwortet, erscheint die Lösung.
5. **Keiner wusste es:** Die Lösung erscheint, niemand bekommt oder verliert weitere Punkte.

Punktestände können negativ werden. Ob eine Antwort als Frage formuliert sein muss, entscheidet der Host.

### Wer das nächste Feld wählt **(Vorschlag, wie in der Sendung)**

Die App zeigt an, wer dran ist: wer zuletzt richtig geantwortet hat. War niemand richtig, bleibt es beim bisherigen Spieler. In Runde 1 beginnt ein zufälliger Spieler, in Runde 2 der mit den wenigsten Punkten; bei Gleichstand entscheidet der Zufall. Der Host kann den Spieler jederzeit umstellen.

### Versteckte Einsatz-Felder

- Eines in Runde 1, zwei in Runde 2, die beiden in verschiedenen Kategorien.
- Der Host legt sie im Editor fest oder lässt sie zufällig verteilen. Der Zufall verteilt bei jedem Spielstart neu und nur auf ausgefüllte Felder. Ein von Hand gesetztes Einsatz-Feld, das nicht ausgefüllt ist, entfällt.
- Wird eines geöffnet, zeigt der Fernseher zuerst nur einen Hinweis. Es spielt allein, wer gerade das Feld wählen durfte.
- Der Host tippt den Einsatz ein, erst dann erscheint die Aufgabe. Erlaubt ist 0 bis zum eigenen Punktestand, mindestens aber bis zum höchsten Feldwert der Runde (500 oder 1000). **(Vorschlag, wie in der Sendung)**
- Richtig addiert den Einsatz, falsch zieht ihn ab. Danach erscheint die Lösung, niemand sonst darf antworten.

### Rundenende

Eine Runde endet, wenn alle Felder gespielt sind oder der Host sie vorzeitig beendet. Vor dem vorzeitigen Ende fragt die App nach.

### Finale

1. Der Fernseher zeigt die Kategorie. Die Spieler schreiben ihren Einsatz auf einen Zettel.
2. Mitspielen darf, wer mehr als 0 Punkte hat. Der Einsatz liegt zwischen 0 und dem eigenen Punktestand. Hat niemand Punkte, entfällt das Finale. **(Vorschlag, wie in der Sendung)**
3. Der Host zeigt die Aufgabe. Ist eine eigene Hintergrundmusik hinterlegt, kann er sie laufen lassen, während alle schreiben. Die Spieler schreiben ihre Lösung auf.
4. Aufgelöst wird vom niedrigsten zum höchsten Punktestand. Pro Spieler tippt der Host den Einsatz vom Zettel ein und klickt „Richtig“ oder „Falsch“.
5. Danach erscheinen Lösung und Rangliste. Bei Gleichstand gibt es mehrere Sieger.

Ohne Finale folgt die Rangliste direkt auf die letzte Runde.

## Die zwei Bildschirme

**Fernseher:** Brett, Aufgabe, freigegebene Lösung, Punktestände und wer gerade wählt. Keine Bedienelemente. Gut lesbar von der Couch aus; lange Texte werden automatisch kleiner.

**Laptop:** Dasselbe Brett zum Anklicken, dazu Aufgabe und Lösung im Klartext, Spielerknöpfe, Richtig/Falsch, „Keiner wusste es“, Tonsteuerung, Rückgängig und Punktekorrektur. Einsatz-Felder sind hier für den Host dezent markiert.

- Beim Spielstart sucht die App den zweiten Bildschirm und öffnet das Brett dort im Vollbild. Gibt es mehrere, wählt der Host.
- Findet sie nur einen, erklärt sie „Windows-Taste + P, dann Erweitern“. Der Host kann das Brett trotzdem als normales Fenster öffnen, etwa zum Üben.
- Solange nur ein Bildschirm erkannt wird, sind Lösung und Einsatz-Felder auf dem Laptop verdeckt und erscheinen erst nach einem Klick. Der Fernseher könnte den Laptop gerade spiegeln („Duplizieren“), und dann sähen alle mit. Das gilt auch, wenn sich die Bildschirme mitten im Spiel ändern. **(Vorschlag)**
- Wird das Kabel im Spiel gezogen, läuft das Spiel auf dem Laptop weiter. Sobald der Fernseher wieder da ist, lässt sich das Brett erneut öffnen und zeigt den aktuellen Stand.
- Ton läuft über das in Windows eingestellte Ausgabegerät.

**Aussehen:** Blaues Brett, goldene Zahlen, weiße Schrift, angelehnt an die Sendung.

## Korrekturen im Spiel

- „Rückgängig“ nimmt den letzten Schritt zurück und lässt sich mehrfach benutzen, bis zum Spielbeginn. Dazu zählen Feld öffnen, Richtig/Falsch, Einsätze, Rundenwechsel und Punktekorrekturen.
- Punktestände lassen sich jederzeit von Hand ändern.
- Der Stand wird nach jedem Schritt gespeichert. Nach Schließen oder Absturz bietet die App an, weiterzuspielen.

## Startseite und Editor

**Startseite:** Liste aller Spiele mit Fortschritt („34 von 61 ausgefüllt“). Aktionen: neu, bearbeiten, spielen, weiterspielen, kopieren, löschen (mit Rückfrage), als eine Datei exportieren, importieren.

**Editor:**

- Reiter für Runde 1, Runde 2 und Finale, soweit eingeschaltet. Links das Brett, rechts das gewählte Feld.
- Ein Feld hat Text, Lösung, optional ein Bild und einen Ton. Es ist ausgefüllt, wenn es eine Lösung und mindestens Text, Bild oder Ton hat. Für die Aufgabe im Finale gilt dasselbe.
- Das Finale hat zusätzlich einen eigenen Platz für Hintergrundmusik, getrennt vom Ton der Aufgabe. Sie ist freiwillig und zählt nicht zum Fortschritt.
- Bilder: JPG, PNG, WebP, GIF. Töne: MP3, WAV, OGG, M4A. Die App kopiert sie zum Spiel, die Originale dürfen danach verschoben oder gelöscht werden.
- Gespeichert wird automatisch.
- Die Vorschau zeigt ein Feld so, wie es auf dem Fernseher aussehen wird.
- Wird ein Spiel verkleinert, bleiben ausgeblendete Einträge erhalten und kommen beim Vergrößern zurück. **(Vorschlag)**

**Vor dem Start** listet die App auf, was fehlt. Der Host kann trotzdem starten. Nicht ausgefüllte Felder sind dann auf dem Brett schon weg. Ein unvollständiges Finale entfällt.

**Mehrfach spielen:** Ein Spiel lässt sich beliebig oft neu starten. Pro Spiel gibt es höchstens einen unterbrochenen Stand; ein Neustart ersetzt ihn nach Rückfrage. Änderungen im Editor wirken sich nicht auf ein unterbrochenes Spiel aus. **(Vorschlag)**

## Was der Umsetzung überlassen bleibt

- Aufbau des Codes, Bibliotheken, Dateiformate und Speicherort der Spiele.
- Genaue Gestaltung, Schriften, Übergänge und Tastenkürzel.
- Art der Tests. Die Spielregeln müssen automatisch getestet sein. Der gesamte Ablauf mit beiden Fenstern wird vor der Übergabe einmal durchgespielt.

## Fertig ist es, wenn

- der Host auf einem Windows-Laptop die `.exe` startet, ein Spiel mit Text, Bild und Ton anlegt und es nach einem Neustart der App wiederfindet,
- ein volles Spiel mit beiden Runden, Einsatz-Feldern und Finale auf dem Fernseher durchläuft und die Punkte stimmen,
- ein kleines Spiel mit einer Runde und 4 Kategorien ohne Finale genauso funktioniert,
- die App mitten im Spiel geschlossen und an derselben Stelle fortgesetzt werden kann.
