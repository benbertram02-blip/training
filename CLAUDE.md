# Training – persönliche Trainings-PWA

Eine kleine Web-App für genau einen Nutzer: Krafttraining (3×/Woche) erfassen und den
Laufplan bis zum Halbmarathon am 02.05.2027 abhaken. Läuft komplett offline auf dem Handy,
Daten liegen nur lokal in IndexedDB. Kein Server, kein Login, kein Tracking.

Der Nutzer ist kein Programmierer: Erklärungen auf Deutsch, kurz und ohne Fachjargon.

## Befehle

Node liegt in `~/.local/node` (in `~/.zprofile` eingetragen). In Tool-Shells vorher:
`export PATH="$HOME/.local/node/bin:$PATH"`

| Zweck | Befehl |
|---|---|
| Entwicklung | `npm run dev` |
| Typprüfung | `npm run typecheck` |
| Linting | `npm run lint` |
| Logik-Tests (Vitest) | `npm test` |
| Ablauf-Tests (Playwright) | `npm run e2e` |
| Build | `npm run build` |
| Alles prüfen | `npm run check` |
| App-Icons neu erzeugen | `node scripts/make-icons.mjs` (schreibt `public/icons/`) |

## Aufbau

```
src/
  lib/        date.ts (lokale Kalendertage), format.ts (kg mit Komma)
  domain/     reine Logik ohne Datenbank, alles mit Tests
    types.ts       Datenmodell
    seed.ts        Startplan (Übungen, Einheiten) – nur beim ersten Start geschrieben
    runPlan.ts     Laufplan (fest im Code, Läufe haben ihr Originaldatum als ID)
    week.ts        Woche auflösen, Verschieben/Tauschen/Dauerhaft, Hinweise
    session.ts     Training: vorausfüllen, abhaken, Sätze, Tauschen, Zusammenfassung
    progression.ts Steigerungsvorschlag
    load.ts        Körpergewicht, Gesamtgewicht, Epley-1RM
    schema.ts      zod-Prüfung für Import
    stats.ts       Fortschritt: Verlauf je Übung, Trend, Sätze pro Muskel, Laufstatistik
    plan.ts        Plan bearbeiten (Grenzen für Sätze, Wdh., Pausen)
    report.ts      CSV, Text „Für Claude“, Erinnerung an die Sicherung
  db/         Dexie-Datenbank, Zugriffe (repo.ts), Sicherung (backup.ts)
  ui/ screens/ React-Oberfläche
e2e/          Playwright: Abläufe + Screenshots (feste Uhrzeit per page.clock, Ordner screenshots/)
              bigdata.ts erzeugt Testdaten mit der App-Logik; perf.spec.ts misst 500 Trainings bei 4× gebremster CPU
```

## Datenmodell in einem Satz

Plan (`templates`) → Übungen (`exercises`, stabile IDs verbinden den Verlauf) → jedes Training
(`sessions`) speichert eine **Kopie** der Planvorgaben und das damalige Körpergewicht. Planänderungen
verfälschen deshalb nie alte Trainings. Wochen-Verschiebungen stehen in `weekPlans` (nur diese Woche),
dauerhafte Änderungen als `schedule`-Eintrag „ab Woche X“ in der Einheit. Läufe sind getrennt
(`runLogs`, Schlüssel = Originaldatum des Laufs), damit später eine Strava-Anbindung möglich bleibt.

## Regeln (nicht verhandelbar)

- **Datum:** immer lokale Kalendertage `JJJJ-MM-TT` über `src/lib/date.ts`. Nie `toISOString()` für Tage.
- **Timer:** Endzeitpunkt speichern (`restTimer.endsAt`), nie Sekunden mitzählen.
- **Speichern:** jede Eingabe sofort per `mutateSession` (eine Transaktion). Kein „Speichern“-Knopf.
- **Doppeltippen:** `startSession` gibt ein laufendes Training zurück statt ein zweites anzulegen;
  `completeSet` auf einen erledigten Satz ändert nichts.
- **Datenbank-Updates:** Eine veröffentlichte `db.version(n)` NIE ändern. Neue Version anlegen,
  nie Tabellen entfernen, Umwandlungen in `.upgrade()` und Test in `src/db/migrations.test.ts`.
- **Import:** erst komplett prüfen (`parseImport`), dann in einer Transaktion ersetzen (`importAll`).
- **Updates der App:** nie mitten im Training neu laden, nur Hinweis „Update verfügbar“ zeigen.
- **Webadresse:** Die Daten hängen an der Adresse (Origin + Pfad). `BASE_PATH` und Repo-Name nie ändern,
  ohne den Nutzer vorher zu warnen und eine Sicherung exportieren zu lassen.
- **Datenschutz:** Ins Repo kommt nur Code und der Trainingsplan. Nie Sicherungen, Körpergewicht,
  Trainingsdaten oder Zugangsdaten committen (siehe `.gitignore`).
- **Strava:** keine Anbindung in dieser Version, nie nach Zugangsdaten fragen.
- **Vorbilder:** Bedienideen von Hevy/LiftLog ja, aber keinen Code (LiftLog ist AGPL-3.0), keine Logos,
  Namen, Bilder oder Texte übernehmen.
- **Oberfläche:** Deutsch, Woche ab Montag, Datum TT.MM.JJJJ, kg mit Komma, Tippflächen ≥ 48 px,
  Eingabe-Schrift ≥ 16 px, `prefers-reduced-motion` beachten.

## Bekannte Punkte

- `npm audit` meldet 4 mittlere Lücken in `glob`/`minimatch` über `workbox-build`. Das läuft nur beim
  Bauen auf eigenen Dateien, nichts davon landet in der App. Bei neuen vite-plugin-pwa-Versionen prüfen.
- TypeScript bleibt auf 6.0.x, weil typescript-eslint 7.x noch nicht unterstützt.
- Selten genutzte Seiten (Fortschritt, Plan, Datensicherung) werden per `lazy()` nachgeladen. Der Service Worker
  speichert alle Teile vorab, offline geht also alles (Test: `e2e/offline.spec.ts`). zod steckt nur im
  Datensicherungs-Teil (`src/db/importFile.ts`), nicht im Startcode.
- iPhone: Die installierte App (Home-Bildschirm) hat einen eigenen Speicher, getrennt von Safari. Darauf wird in
  „Mehr“ hingewiesen.
- Der Update-Hinweis (`src/ui/UpdateBanner.tsx`) ist nicht automatisch getestet (bräuchte zwei Builds).
- „Letztes Mal“ im Training wird einmal geladen (nicht per useLiveQuery): Sonst lädt jedes Abhaken den ganzen
  Verlauf der Übungen neu, was bei vielen Trainings spürbar wird.
- 1RM ist eine Schätzung: immer mit einer Nachkommastelle anzeigen (`formatOneDecimal`), echte Gewichte mit `formatKg`.
- Dips/Klimmzüge (Zusatzgewicht): Eingetragen wird nur das Zusatzgewicht. Fortschritt, Trend, Diagramm und Bestwerte
  vergleichen NUR das Zusatzgewicht (Wunsch des Nutzers: schwankendes Körpergewicht soll nichts verfälschen), kein 1RM.
  Das Gesamtgewicht (Körper + Zusatz) erscheint nur als Info im Training, im Volumen, in CSV und im Claude-Text.

