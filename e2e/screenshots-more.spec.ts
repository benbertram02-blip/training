import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { bigBackup } from './bigdata';
import { at, expectNoHorizontalScroll, onboarding, watchConsole } from './helpers';

/** Screenshots der übrigen Bereiche mit 8 Wochen Beispieldaten (Ordner screenshots/, nicht im Repo). */
test('Screenshots: Woche, Fortschritt, Plan, Datensicherung', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watchConsole(page);
  const dir = `screenshots/${info.project.name}`;
  const shot = async (name: string, fullPage = false) => {
    await expectNoHorizontalScroll(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage });
  };
  const file = info.outputPath('8-wochen.json');
  await writeFile(file, bigBackup(24, '2026-12-15'));

  await page.clock.setFixedTime(at('2026-12-15', '07:30'));
  await onboarding(page);
  await page.goto('/#/mehr/sicherung');
  await page.getByLabel('Sicherungsdatei auswählen').setInputFiles(file);
  await expect(page.getByRole('dialog', { name: 'Sicherung einlesen?' })).toBeVisible();
  await shot('20-einlesen-vorschau');
  await page.getByRole('button', { name: 'Daten ersetzen' }).click();
  await expect(page.getByText('Sicherung eingelesen: 24 Trainings')).toBeVisible();
  await page.reload(); // Hinweis unten ausblenden
  await expect(page.getByRole('button', { name: 'Sicherung erstellen' })).toBeVisible();
  await shot('21-datensicherung', true);

  const tabs = page.getByRole('navigation', { name: 'Bereiche' });
  await tabs.getByRole('button', { name: 'Woche' }).click();
  await expect(page.getByRole('heading', { name: 'Diese Woche' })).toBeVisible();
  await shot('10-woche', true);

  // Verschieben: Auswahl und Tauschen
  await page.getByRole('button', { name: /^Rücken \/ Bizeps \/ Bauch, geplant: Optionen$/ }).click();
  await shot('11-woche-optionen');
  await page.getByRole('button', { name: 'Auf anderen Tag verschieben' }).click();
  await page.getByRole('button', { name: /^Auf Donnerstag/ }).click();
  await shot('12-woche-tauschen');
  await page.getByRole('button', { name: 'Abbrechen' }).click();

  await tabs.getByRole('button', { name: 'Fortschritt' }).click();
  await expect(page.getByText('Wirst du stärker?')).toBeVisible();
  await shot('13-fortschritt', true);
  await page.getByRole('button', { name: /^Weighted Klimmzüge/ }).click();
  await expect(page.getByText('Bestes Gesamt', { exact: true })).toBeVisible();
  await shot('14-uebung', true);
  await page.goto('/#/fortschritt/verlauf');
  await expect(page.getByText('Alle Trainings (24)')).toBeVisible();
  await shot('15-verlauf');

  await page.goto('/#/mehr');
  await shot('16-mehr', true);
  await page.getByRole('button', { name: 'Plan bearbeiten' }).click();
  await shot('17-plan', true);
  await page.getByRole('button', { name: /^Rücken \/ Bizeps \/ Bauch/ }).click();
  await shot('18-einheit');
  await page.getByRole('button', { name: /^2\. T-Bar-Rudern/ }).click();
  await shot('19-uebung-im-plan');

  // Erinnerung an die Sicherung (16 Tage später)
  await page.clock.setFixedTime(at('2026-12-31', '07:30'));
  await page.goto('/');
  await expect(page.getByText('Letzte Sicherung vor 16 Tagen')).toBeVisible();
  await page.getByText('Letzte Sicherung vor 16 Tagen').scrollIntoViewIfNeeded();
  await shot('22-heute-erinnerung');
  expect(errors).toEqual([]);
});
