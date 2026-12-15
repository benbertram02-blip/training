import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  formatDate,
  formatDateLong,
  formatDuration,
  isLocalDate,
  todayLocal,
  weekdayOf,
  weekStartOf,
} from './date';

describe('lokale Kalendertage', () => {
  it('läuft in deutscher Zeitzone', () => {
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(-120);
    expect(new Date(2026, 11, 1).getTimezoneOffset()).toBe(-60);
  });

  it('Training um 00:30 Uhr gehört zum neuen Tag (nicht UTC-Vortag)', () => {
    const halbEins = new Date(2026, 11, 16, 0, 30).getTime();
    expect(todayLocal(halbEins)).toBe('2026-12-16');
    // In UTC wäre es noch der 15.
    expect(new Date(halbEins).toISOString().slice(0, 10)).toBe('2026-12-15');
  });

  it('23:59 Uhr bleibt am selben Tag', () => {
    expect(todayLocal(new Date(2026, 11, 15, 23, 59).getTime())).toBe('2026-12-15');
  });

  it('Zeitumstellung im März verschiebt keine Tage', () => {
    // 28.03.2027: Uhr springt von 2 auf 3 Uhr
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(diffDays('2027-03-27', '2027-03-29')).toBe(2);
    expect(weekStartOf('2027-03-28')).toBe('2027-03-22');
    expect(weekStartOf('2027-03-29')).toBe('2027-03-29');
    expect(todayLocal(new Date(2027, 2, 28, 0, 30).getTime())).toBe('2027-03-28');
    expect(todayLocal(new Date(2027, 2, 28, 3, 30).getTime())).toBe('2027-03-28');
  });

  it('Zeitumstellung im Oktober verschiebt keine Tage', () => {
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
    expect(diffDays('2026-10-20', '2026-10-30')).toBe(10);
    expect(weekStartOf('2026-10-25')).toBe('2026-10-19');
  });

  it('Woche beginnt am Montag', () => {
    expect(weekdayOf('2026-12-14')).toBe(1);
    expect(weekdayOf('2026-12-20')).toBe(7);
    expect(weekStartOf('2026-12-15')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21');
    // Jahreswechsel
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28');
  });

  it('formatiert TT.MM.JJJJ', () => {
    expect(formatDate('2027-05-02')).toBe('02.05.2027');
    expect(formatDateLong('2026-12-15')).toBe('Dienstag, 15.12.2026');
  });

  it('erkennt ungültige Daten', () => {
    expect(isLocalDate('2026-02-30')).toBe(false);
    expect(isLocalDate('2026-12-15')).toBe(true);
    expect(isLocalDate('15.12.2026')).toBe(false);
    expect(isLocalDate(20261215)).toBe(false);
  });

  it('formatiert Dauern', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(-3)).toBe('0:00');
  });
});

describe('Kalenderwoche', () => {
  it('ISO-Wochen am Jahreswechsel', async () => {
    const { isoWeek, formatWeekRange } = await import('./date');
    expect(isoWeek('2026-12-14')).toBe(51);
    expect(isoWeek('2026-12-31')).toBe(53);
    expect(isoWeek('2027-01-03')).toBe(53);
    expect(isoWeek('2027-01-04')).toBe(1);
    expect(isoWeek('2027-05-02')).toBe(17);
    expect(formatWeekRange('2026-12-28')).toBe('28.12.–03.01.2027');
  });
});
