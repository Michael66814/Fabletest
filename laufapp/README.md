# Laufbuch

Eine App für Läufe, Statistik und Schuhkilometer. Sie läuft im Browser und lässt sich
auf Android wie eine normale App installieren. Alle Daten bleiben auf dem Gerät: Es gibt
kein Konto, keinen Server und keine laufenden Kosten.

## Aufs Handy bringen

Die App braucht eine HTTPS-Adresse. Kostenlos geht das mit GitHub Pages:

1. Im Repository unter **Settings → Pages** bei „Source“ „Deploy from a branch“ wählen,
   dazu den Branch mit diesem Ordner und `/ (root)`.
2. Nach ein bis zwei Minuten auf dem Handy in Chrome
   `https://<name>.github.io/<repository>/laufapp/` öffnen.
3. Im Chrome-Menü „Zum Startbildschirm hinzufügen“ und dann „Installieren“ wählen.

Veröffentlicht wird nur der Programmcode. **Trainingsdaten, CSV-Dateien und Sicherungen
gehören nicht ins Repository.**

## Quer- und Hochformat

Im Querformat steht alles auf einer Seite: links die Läufe, in der Mitte „Dein Jahr“ mit einem
Punkt pro Lauf aus den letzten 12 Monaten (nach oben scrollen zeigt ältere), rechts Schuhe und Strecken, unten die Monate als Hügel.
Wochen und Monate lassen sich zur Seite wischen, bis zum ersten Lauf. Antippen zeigt den genauen Wert,
ein Punkt öffnet seinen Lauf, ein Schuh die Liste seiner Läufe samt „Bearbeiten“.
Dort lässt sich ein Schuh auch ausmustern. „Alle“ zeigt aktive und ausgemusterte Schuhe getrennt. Im Hochformat wechselt man
über das Menü unten oder durch Wischen: Läufe, Statistik, Form, Schuhe, Plan, Daten.

## Designs

Ein Tipp auf die Sonne (nachts auf den Mond) öffnet das Designmenü, im Hochformat steht es unter „Daten“: Morgen, Nacht, Abend,
Winter, Küste und Wald. Die Wahl liegt bei den Einstellungen und damit in der Sicherung. Farben stehen in `css/designs.css`, die
Hintergrundbilder daneben. Ein neues Design braucht dort einen Abschnitt, ein Bild (1333 × 728) und einen Namen in `DESIGNS` in `js/app.js`.

## Läufe eintragen und finden

Die Zeit geht mit Doppelpunkt oder Komma (`52:30` oder `52,30`). Werte, die nach einem Tippfehler aussehen, speichert die
App erst nach einer Rückfrage. Höhenmeter, maximaler Puls und Anstrengung (1 bis 10) sind freiwillig; stehen sie nur in der
Notiz (`250 HM`, `Puls max. 180`), übernimmt die App die ersten beiden beim Import. Die Lupe neben „Läufe“ durchsucht die Notizen.

## Läufe importieren

Unter „Daten“ nimmt die App:

- **ZIP oder FIT aus Garmin Connect**, einzeln oder als Gesamtexport. Übernommen werden nur Läufe.
- **CSV-Tabellen.** Pflicht sind Datum und Distanz, der Rest ist optional:

  ```
  Datum;Distanz;Zeit;Schuh;Puls;5 km;Notiz
  23.05.2026;10,5;52:30;Pegasus;148;;
  ```

  `5 km` ist die Zeit einer 5-km-Teilstrecke in einem längeren Lauf. Unbekannte Schuhe legt die App an.

Doppelte Läufe erkennt die App an Datum, Distanz und Zeit. Kommt eine Garmin-Datei zu einem
schon notierten Lauf, ergänzt sie ihn; Schuh, Notiz und Anstrengung bleiben.
Eine Tabelle trägt bei schon vorhandenen Läufen nur fehlende Notizen nach (`Datum;Distanz;Notiz` genügt).

## Trainingsplan

Im Querformat liegt der Plan auf der zweiten Seite: nach links wischen. Er zeigt, was heute ansteht, die Woche
und die Kilometer aller Wochen; abgelaufene Pläne stehen unter „Vergangene Pläne“. Geladen wird er als Datei:

```json
{ "format": "laufplan", "version": 1, "name": "Beispielplan",
  "wochen": [{ "name": "Entlastung", "hinweis": "", "tage": [
    { "datum": "2030-01-07", "titel": "Schwelle 3 × 8 min", "km": 9, "hart": true, "schritte": ["…"], "hinweis": "", "kraft": "a" }] }],
  "kraft": { "a": { "name": "Oberkörper A", "uebungen": [["Rudern", "3 × 10"]] } },
  "infos": [{ "titel": "Tempi", "zeilen": [["Locker", "Zone 2"], "oder nur Text"] }] }
```

Pflicht sind Name, Wochen, Datum und Titel. **Änderungen kommen von selbst in die App:** `node plan/verpacken.mjs <datei>`
legt den Plan verschlüsselt als `plan/plan.json` ab, die App holt ihn beim Öffnen. Lesen kann ihn nur, wer den privaten
Schlüssel hat. Er steht als `schluessel` in der Plan-Datei, die einmal von Hand geladen wird, und gehört wie der Klartext
nie ins Repository.

Tage ohne Lauf lassen sich abhaken. In der Wochenansicht tauscht man zwei Tage, indem man einen lange drückt und auf den
anderen zieht. Hält man zwei Tage gleichzeitig gedrückt, werden sie zu einem Doppeltraining, der andere Tag wird frei;
„Tag trennen“ in der Tagesansicht verschiebt eine der Einheiten wieder auf einen anderen Tag.
„Trainingstag erstellen“ legt eine eigene Einheit auf einen Tag der Woche: Ein freier Tag wird ersetzt, sonst entsteht ein
Doppeltraining. Alle Änderungen werden getrennt vom Plan gespeichert und bleiben deshalb auch bei einer neuen Fassung erhalten.

## Form

Dritte Seite im Querformat. Oben steht das Tempo lockerer Läufe, umgerechnet auf Puls 150, unten das Tempotraining. Das liest die
App aus den Notizen: `3× 8 min @ 4:15 (4:12)`, `5× 1000 m @ 3:55`, `20 min 4:20` oder `5 km 19:50`. In Klammern steht das gelaufene
Tempo, es zählt vor dem geplanten. Verglichen wird immer dieselbe Einheit. Welche Läufe zählen, steht in `lockereLaeufe` und
`tempoEinheiten` in `js/stats.js`.

## Läufe nach Strecke

Ein Lauf zählt zur längsten Strecke, die er schafft: 5 bis unter 10 km als 5 km, 10 bis unter 15 km
als 10 km und so weiter. Alles unter 5 km steht unter „<5 km“, das Ende der Reihe sind Marathon, 50 km und 100 km.

Wer unterwegs die Schuhe wechselt, trägt zwei Läufe ein und tippt auf der Seite eines Laufs auf
„Als einen Lauf zählen“. Dann ist es überall ein Lauf, nur bei den Schuhen zählt jeder Teil für sich.

## Automatischer Abgleich

Den gibt es noch nicht. Die Strava-API setzt seit Juni 2026 ein Strava-Abo voraus, Garmins eigene
API ist für Firmen gedacht, und inoffizielle Zugänge fallen immer wieder aus.

## Entwickeln

Kein Build-Schritt, keine Abhängigkeiten. `node tools/serve.js` im Hauptordner starten und
<http://localhost:8080/laufapp/> öffnen. Tests: `npm test` in diesem Ordner.

Die App startet immer aus ihrem eigenen Speicher und holt eine neue Fassung im Hintergrund.
Nach jeder Änderung meldet `npm test` die neue Kennung für `sw.js`. Ohne sie merkt eine geöffnete
App nichts von der neuen Fassung. Neue Dateien müssen in die Liste in `sw.js`, sonst fehlen sie offline. Die Schrift Schibsted Grotesk
steht unter der SIL Open Font License (`fonts/OFL.txt`).
