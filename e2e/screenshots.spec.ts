import { expect, test } from '@playwright/test';
import { at, expectNoHorizontalScroll, onboarding, watchConsole } from './helpers';
import { logPullLastWeek, logPushMonday } from './history';

/**
 * Erzeugt Screenshots in Handygröße (Ordner screenshots/, nicht im Repo).
 * Gleichzeitig ein realistischer Durchlauf: Vorwoche, Montag, heute.
 */
test('Screenshots: Heute und Training erfassen', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watchConsole(page);
  const dir = `screenshots/${info.project.name}`;
  const shot = async (name: string, fullPage = false) => {
    await expectNoHorizontalScroll(page);
    await page.waitForTimeout(1100); // Uhren im Bild einmal ticken lassen
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage });
  };

  await page.clock.setFixedTime(at('2026-12-08', '17:55'));
  await onboarding(page);
  await logPullLastWeek(page);
  await logPushMonday(page);

  // Dienstag, 15.12.2026, 17:30
  await page.clock.setFixedTime(at('2026-12-15', '17:30'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Heute' })).toBeVisible();
  await shot('1-heute');

  // Training starten
  await page.getByRole('button', { name: 'Training starten' }).click();
  await expect(page.getByLabel('Weighted Klimmzüge, Satz 1 Zusatzgewicht in kg')).toHaveValue('15');
  await shot('2-training-start');

  // Aufwärmsatz mit einem Tipp, Satz 1 mit +2,5 kg
  await page.clock.setFixedTime(at('2026-12-15', '17:34'));
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Aufwärmsatz abhaken' }).click();
  await expect(page.getByRole('button', { name: 'Weighted Klimmzüge, Aufwärmsatz erledigt – Häkchen entfernen' })).toBeVisible();
  await page.getByRole('button', { name: '2,5 kg mehr' }).click();
  await expect(page.getByLabel('Weighted Klimmzüge, Satz 1 Zusatzgewicht in kg')).toHaveValue('17,5');
  await page.clock.setFixedTime(at('2026-12-15', '17:36'));
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 abhaken' }).click();
  await expect(page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText('3:00');
  await page.clock.setFixedTime(new Date(at('2026-12-15', '17:36').getTime() + 46_000));
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByRole('timer')).toContainText('2:14');
  await shot('3-training-pause');

  // Steigerungsvorschlag bei T-Bar-Rudern
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 2 abhaken' }).click();
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await page.getByRole('button', { name: 'Weighted Klimmzüge, Satz 3 abhaken' }).click();
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await page.locator('section[aria-label="T-Bar-Rudern"]').scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const el = document.querySelector('section[aria-label="T-Bar-Rudern"]');
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 64);
  });
  await shot('4-training-steigerung');

  // Vorschlag übernehmen, abhaken, beenden
  await page.getByRole('button', { name: 'Übernehmen' }).first().click();
  for (const label of ['Aufwärmsatz', 'Satz 1', 'Satz 2', 'Satz 3']) {
    await page.getByRole('button', { name: `T-Bar-Rudern, ${label} abhaken` }).click();
  }
  await page.clock.setFixedTime(at('2026-12-15', '18:12'));
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await shot('5-beenden');
  await page.getByRole('button', { name: 'Beenden und speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Training gespeichert' })).toBeVisible();
  await expect(page.getByText('Neue Bestwerte')).toBeVisible();
  await shot('6-zusammenfassung');

  // Donnerstag: Lauftag, kein Krafttraining
  await page.clock.setFixedTime(at('2026-12-17', '07:30'));
  await page.goto('/');
  await expect(page.getByText('Kein Krafttraining heute')).toBeVisible();
  await shot('7-heute-lauftag');
  await page.getByRole('button', { name: 'Als erledigt abhaken' }).click();
  await expect(page.getByRole('button', { name: 'Erledigt', exact: true })).toBeVisible();

  expect(errors).toEqual([]);
});
