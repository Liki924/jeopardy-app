# Jeopardy für den Spieleabend

Ein Programm für Windows 10 und 11: Du trägst deine eigenen Fragen ein, der Fernseher zeigt das Spielbrett, und auf dem Laptop steuerst du das Spiel. Nur du siehst dort die Lösungen.

## Herunterladen und starten

1. [Jeopardy.exe herunterladen](https://github.com/Liki924/jeopardy-app/releases/latest/download/Jeopardy.exe). Installieren musst du nichts.
2. Doppelklicke die Datei. Bis das Fenster erscheint, können ein paar Sekunden vergehen.
3. Beim ersten Mal warnt Windows wahrscheinlich vor einem unbekannten Herausgeber, weil das Programm nicht signiert ist. Klicke auf **Weitere Informationen** und dann auf **Trotzdem ausführen**.

Internet braucht das Programm nur zum Herunterladen.

## Ein Spiel anlegen

1. Klicke auf **Neues Spiel anlegen** und gib dem Spiel einen Namen.
2. Trage oben im Brett die Kategorien ein.
3. Klicke ein Feld an und fülle rechts Aufgabe und Lösung aus. Wie in der Sendung steht auf dem Fernseher die Antwort, und die Spieler nennen die passende Frage:
   - Aufgabe: „Dieses Schiff sank 1912 auf seiner Jungfernfahrt.“
   - Lösung: „Was ist die Titanic?“
4. Füge bei Bedarf ein Bild oder einen Ton hinzu. Möglich sind JPG, PNG, WebP und GIF, außerdem MP3, WAV, OGG und M4A.

Ein volles Spiel hat 61 Aufgaben. Kürzer geht es mit einer Runde, weniger Kategorien oder ohne Finale. Gespeichert wird von selbst.

Mit **Exportieren** machst du aus einem Spiel eine einzelne Datei, zum Beispiel als Sicherung oder für jemand anderen. **Spiel importieren** liest sie wieder ein.

## Fernseher anschließen

1. Verbinde den Laptop per HDMI mit dem Fernseher.
2. Drücke **Windows-Taste + P** und wähle **Erweitern**. Bei „Duplizieren“ sähen alle deine Lösungen.
3. Starte das Spiel. Das Brett erscheint von selbst auf dem Fernseher.

**Probiere das vor dem Spieleabend einmal aus:** Ist das Brett im Vollbild auf dem Fernseher? Kommt der Ton aus dem Fernseher? Falls nicht, klicke in Windows unten rechts auf das Lautsprechersymbol und wähle den Fernseher als Ausgabegerät.

## So läuft das Spiel

- Klicke das gewünschte Feld an und lies die Aufgabe vor.
- Wer zuerst ruft, darf antworten. Du wählst den Namen aus und klickst **Richtig** oder **Falsch**. Nach einer falschen Antwort dürfen die anderen noch.
- Wer richtig liegt, wählt das nächste Feld.
- Hinter manchen Feldern steckt ein **Einsatz-Feld**. Dort spielt nur, wer gerade gewählt hat, und setzt vorher Punkte.
- Im Finale schreiben alle Einsatz und Lösung auf Zettel. Du tippst die Einsätze beim Auflösen ein. Mitspielen darf, wer mehr als 0 Punkte hat.

Verklickt? **Rückgängig** nimmt beliebig viele Schritte zurück. Mit **Ändern** neben einem Namen korrigierst du Punkte. Schließt du das Programm mitten im Spiel, geht es später mit **Weiterspielen** an derselben Stelle weiter.

| Taste | Wirkung |
|---|---|
| `1` bis `6` | Spieler auswählen |
| `R` | Richtig |
| `F` | Falsch |
| `K` | Keiner wusste es |
| `Strg` + `Z` | Rückgängig |

## Am Programm arbeiten

Benötigt Node.js 22.

```bash
npm install
npm start
npm run test:unit
npm run test:e2e
```

Bei jedem Push auf `main` testet GitHub das Programm auf Windows und baut `Jeopardy.exe`. Eine neue Versionsnummer in `package.json` veröffentlicht sie als Release.

Dieses Projekt ist privat entstanden und hat keine Verbindung zur Fernsehsendung. Die Schriften Anton, Archivo und Young Serif stehen unter der SIL Open Font License.
