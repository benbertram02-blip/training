import { expect, test } from '@playwright/test';
import { at, expectNoHorizontalScroll, onboarding, watchConsole } from './helpers';
import { countSessions, logPullLastWeek } from './history';

test('unveränderter Satz: ein Tipp genügt, und alles übersteht Schließen und Neustart', async ({ page, context }) => {
  const errors = watchConsole(page);
  await page.clock.setFixedTime(at('2026-12-08', '17:55'));
  await onboarding(page);
  await logPullLastWeek(page);

  // Eine Woche später
  await page.clock.setFixedTime(at('2026-12-15', '18:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Training starten' }).click();

  // Vorausgefüllt mit dem letzten Mal
  const weight = page.getByLabel('Weighted Klimmzüge, Satz 1 Zusatzgewicht in kg');
  await expect(weight).toHaveValue('15');
  await expect(page.getByLabel('Weighted Klimmzüge, Satz 1 Wiederholungen')).toHaveValue('8');

  // EIN Tipp aufs Häkchen
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 abhaken' }).click();
  const done = page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 erledigt – Häkchen entfernen' });
  await expect(done).toBeVisible();
  await expect(page.getByRole('timer')).toContainText('3:00');
  await expectNoHorizontalScroll(page);

  // Gewicht für Satz 2 ändern (Komma), dann App "schließen"
  await page.getByLabel('Weighted Klimmzüge, Satz 2 Zusatzgewicht in kg').fill('17,5');
  await page.waitForTimeout(150);
  await page.close();

  const page2 = await context.newPage();
  const errors2 = watchConsole(page2);
  await page2.clock.setFixedTime(at('2026-12-15', '18:01'));
  await page2.goto('/');
  // Startet direkt im laufenden Training
  await expect(page2).toHaveURL(/#\/training\//);
  await expect(page2.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();
  await expect(page2.getByLabel('Weighted Klimmzüge, Satz 2 Zusatzgewicht in kg')).toHaveValue('17,5');
  // Timer läuft vom gespeicherten Endzeitpunkt weiter: 3:00 − 1:00 = 2:00
  await expect(page2.getByRole('timer')).toContainText('2:00');

  expect(errors).toEqual([]);
  expect(errors2).toEqual([]);
});

test('Doppeltippen erzeugt weder doppelte Trainings noch doppelte Sätze', async ({ page }) => {
  const errors = watchConsole(page);
  await page.clock.setFixedTime(at('2026-12-15', '18:00'));
  await onboarding(page);
  await page.getByRole('button', { name: 'Training starten' }).dblclick();
  await expect(page).toHaveURL(/#\/training\//);
  expect(await countSessions(page)).toBe(1);

  // Doppeltippen aufs Häkchen: bleibt abgehakt (zweiter Tipp wird ignoriert)
  await page.getByLabel('Weighted Klimmzüge, Satz 1 Wiederholungen').fill('8');
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 abhaken' }).dblclick();
  await expect(page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();

  // Doppeltippen auf "Satz hinzufügen" fügt zwei Sätze hinzu? Nein: jeder Tipp ist ein bewusster Satz.
  // Hier prüfen wir nur, dass die Zahl der Sätze stimmt (1 Aufwärm + 3 Arbeit).
  const rows = page.locator('section[aria-label="Weighted Klimmzüge"] ol > li');
  await expect(rows).toHaveCount(4);

  // Zurück und erneut starten: es bleibt bei einem Training
  await page.getByRole('button', { name: 'Zur Übersicht (Training läuft weiter)' }).click();
  await page.getByRole('button', { name: 'Training fortsetzen' }).click();
  expect(await countSessions(page)).toBe(1);
  expect(errors).toEqual([]);
});

test('Satz löschen lässt sich rückgängig machen', async ({ page }) => {
  await page.clock.setFixedTime(at('2026-12-15', '18:00'));
  await onboarding(page);
  await page.getByRole('button', { name: 'Training starten' }).click();
  const rows = page.locator('section[aria-label="Weighted Klimmzüge"] ol > li');
  await expect(rows).toHaveCount(4);
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 3: Optionen' }).click();
  await page.getByRole('button', { name: 'Satz löschen' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(4);
});

test('schnelles Abhaken mehrerer Sätze hintereinander: jeder Tipp zählt', async ({ page }) => {
  const errors = watchConsole(page);
  await page.clock.setFixedTime(at('2026-12-08', '17:55'));
  await onboarding(page);
  await logPullLastWeek(page);
  await page.clock.setFixedTime(at('2026-12-15', '18:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Training starten' }).click();

  // Ohne zu warten nacheinander tippen (z. B. beim Nachtragen nach dem Satz)
  const taps = [
    'Weighted Klimmzüge, Aufwärmsatz',
    'Weighted Klimmzüge, Satz 1',
    'Weighted Klimmzüge, Satz 2',
    'Weighted Klimmzüge, Satz 3',
    'T-Bar-Rudern, Aufwärmsatz',
    'T-Bar-Rudern, Satz 1',
    'T-Bar-Rudern, Satz 2',
    'T-Bar-Rudern, Satz 3',
  ];
  for (const t of taps) await page.getByRole('button', { name: `${t} abhaken` }).click();
  for (const t of taps) {
    await expect(page.getByRole('button', { name: `${t} erledigt – Häkchen entfernen` })).toBeVisible();
  }
  await expect(page.getByText('6/14 Sätze')).toBeVisible();
  expect(errors).toEqual([]);
});
