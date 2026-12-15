import { expect, test, type Page } from '@playwright/test';
import { at, expectNoHorizontalScroll, onboarding, watchConsole } from './helpers';
import { finish } from './history';

const day = (page: Page, weekday: string) =>
  page.locator('ol > li').filter({ has: page.getByRole('heading', { name: new RegExp(`^${weekday}`) }) });

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Bereiche' }).getByRole('button', { name });

test('Woche: Rücken Di → Mi, auch wenn Mi belegt ist; die Woche danach bleibt gleich', async ({ page }) => {
  const errors = watchConsole(page);
  await page.clock.setFixedTime(at('2026-12-14', '08:00'));
  await onboarding(page);
  await tab(page, 'Woche').click();
  await expect(page.getByRole('heading', { name: 'Diese Woche' })).toBeVisible();

  // Mittwoch belegen: Beine von Freitag auf Mittwoch (nur diese Woche)
  await day(page, 'Freitag').getByRole('button', { name: /^Beine athletisch, geplant: Optionen$/ }).click();
  await page.getByRole('button', { name: 'Auf anderen Tag verschieben' }).click();
  await page.getByRole('button', { name: /^Auf Mittwoch 16\.12\.$/ }).click();
  const confirm = page.getByRole('dialog', { name: 'Verschieben' });
  await confirm.getByRole('button', { name: 'Verschieben', exact: true }).click();
  await expect(day(page, 'Mittwoch').getByRole('button', { name: /^Beine athletisch, verschoben/ })).toBeVisible();

  // Rücken Di → Mi: dort liegt schon Beine → tauschen
  await day(page, 'Dienstag').getByRole('button', { name: /^Rücken \/ Bizeps \/ Bauch, geplant: Optionen$/ }).click();
  await page.getByRole('button', { name: 'Auf anderen Tag verschieben' }).click();
  await page.getByRole('button', { name: 'Auf Mittwoch 16.12. (dort: Beine)' }).click();
  await expect(confirm).toContainText('Am Mittwoch liegt schon Beine.');
  await confirm.getByRole('button', { name: 'Tauschen (Beine auf Di)' }).click();
  await expect(page.getByText('Getauscht: Rücken am Mi')).toBeVisible();

  const wed = day(page, 'Mittwoch');
  await expect(wed.getByRole('button', { name: /^Rücken \/ Bizeps \/ Bauch, verschoben, ursprünglich Di 15\.12\./ })).toBeVisible();
  await expect(wed.getByRole('button', { name: /^Beine/ })).toHaveCount(0);
  await expect(day(page, 'Dienstag').getByRole('button', { name: /^Beine athletisch, verschoben/ })).toBeVisible();
  await expect(day(page, 'Freitag').getByText('frei', { exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Woche danach: alles am gewohnten Platz
  await page.getByRole('button', { name: 'Nächste Woche' }).click();
  await expect(page.getByRole('heading', { name: 'Nächste Woche' })).toBeVisible();
  await expect(day(page, 'Dienstag').getByRole('button', { name: /^Rücken \/ Bizeps \/ Bauch, geplant: Optionen$/ })).toBeVisible();
  await expect(day(page, 'Mittwoch').getByText('frei', { exact: true })).toBeVisible();
  await expect(day(page, 'Freitag').getByRole('button', { name: /^Beine athletisch, geplant: Optionen$/ })).toBeVisible();

  // Mittwoch: „Heute“ zeigt das Rücken-Training, auch nach Neustart
  await page.clock.setFixedTime(at('2026-12-16', '17:00'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Rücken / Bizeps / Bauch' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Training starten' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Bonus an jedem Tag, im selben Verlauf; Zusatzgewicht 81 + 20 = 101 kg; altes Training behält sein Körpergewicht', async ({
  page,
}) => {
  const errors = watchConsole(page);
  // Samstag: Ruhetag ohne Lauf → Bonus direkt starten
  await page.clock.setFixedTime(at('2026-12-19', '10:00'));
  await onboarding(page, '81');
  await page.getByRole('button', { name: 'Bonus-Einheit starten' }).click();
  await page.getByLabel('Weighted Dips, Satz 1 Zusatzgewicht in kg').fill('20');
  await page.getByLabel('Weighted Dips, Satz 1 Wiederholungen').fill('8');
  await expect(page.getByText('Gesamt: 81 + 20 = 101 kg')).toBeVisible();
  await page.getByRole('button', { name: 'Weighted Dips, Satz 1 abhaken' }).click();
  await expect(page.getByRole('button', { name: 'Weighted Dips, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await finish(page, at('2026-12-19', '10:40'));

  // Körpergewicht ändert sich
  await page.clock.setFixedTime(at('2026-12-21', '08:00'));
  await page.goto('/#/mehr');
  await page.getByLabel('Neues Körpergewicht in kg').fill('85');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Körpergewicht 85 kg gespeichert')).toBeVisible();

  // Bonus für Mittwoch einplanen
  await tab(page, 'Woche').click();
  await day(page, 'Mittwoch').getByRole('button', { name: 'Mi 23.12.: Einheit hinzufügen' }).click();
  await page.getByRole('button', { name: 'Bonus-Einheit einplanen' }).click();
  await expect(day(page, 'Mittwoch').getByRole('button', { name: /^Bonus: Dips & Klimmzüge, geplant: Optionen$/ })).toBeVisible();

  // Mittwoch: Bonus ist die geplante Einheit, vorausgefüllt mit +20 → jetzt 85 + 20
  await page.clock.setFixedTime(at('2026-12-23', '18:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Bonus-Einheit starten' }).click();
  const dips = page.getByLabel('Weighted Dips, Satz 1 Zusatzgewicht in kg');
  await expect(dips).toHaveValue('20');
  await dips.click(); // „Gesamt“ steht beim Satz, den man gerade bearbeitet
  await expect(page.getByText('Gesamt: 85 + 20 = 105 kg')).toBeVisible();
  await page.getByRole('button', { name: 'Weighted Dips, Satz 1 abhaken' }).click();
  await expect(page.getByRole('button', { name: 'Weighted Dips, Satz 1 erledigt – Häkchen entfernen' })).toBeVisible();
  await finish(page, at('2026-12-23', '18:30'));

  // Beide Bonus-Trainings im selben Verlauf
  await page.goto('/#/fortschritt/verlauf');
  await expect(page.getByText('Alle Trainings (2)')).toBeVisible();
  // In der Liste „Alle Trainings“ (mit Datum vorne)
  const rows = page.getByRole('button', { name: /^\w\w \d\d\.12\.2026 · Bonus: Dips & Klimmzüge/ });
  await expect(rows).toHaveCount(2);
  await expectNoHorizontalScroll(page);

  // Das alte Training behält 81 kg
  await page.getByRole('button', { name: /Sa 19\.12\.2026 · Bonus: Dips & Klimmzüge/ }).click();
  await expect(page.getByText('Körpergewicht an diesem Tag: 81 kg')).toBeVisible();
  expect(errors).toEqual([]);
});
