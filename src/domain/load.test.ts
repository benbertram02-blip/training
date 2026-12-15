import { describe, expect, it } from 'vitest';
import { bodyweightAt, effectiveLoad, epley1RM, totalLoadLabel } from './load';

const dips = { loadType: 'added' as const, countsBodyweight: true };
const machine = { loadType: 'weight' as const, countsBodyweight: false };

describe('Gesamtgewicht', () => {
  it('+20 kg bei 81 kg Körpergewicht ergibt 101 kg', () => {
    expect(effectiveLoad(dips, 20, 81)).toBe(101);
    expect(totalLoadLabel(20, 81)).toBe('81 + 20 = 101 kg');
  });

  it('0 kg Zusatz = reines Körpergewicht', () => {
    expect(effectiveLoad(dips, 0, 81)).toBe(81);
  });

  it('Kommawerte', () => {
    expect(effectiveLoad(dips, 22.5, 80.6)).toBe(103.1);
    expect(totalLoadLabel(22.5, 80.6)).toBe('80,6 + 22,5 = 103,1 kg');
  });

  it('normale Übungen nehmen das eingetragene Gewicht', () => {
    expect(effectiveLoad(machine, 60, 81)).toBe(60);
  });

  it('ohne Körpergewicht kein Gesamtgewicht', () => {
    expect(effectiveLoad(dips, 20, null)).toBeNull();
  });
});

describe('Körpergewicht mit Datum', () => {
  const entries = [
    { id: 'a', date: '2026-12-01', kg: 81 },
    { id: 'b', date: '2027-01-10', kg: 83 },
  ];
  it('nimmt den Wert, der damals galt', () => {
    expect(bodyweightAt(entries, '2026-12-15')).toBe(81);
    expect(bodyweightAt(entries, '2027-01-10')).toBe(83);
    expect(bodyweightAt(entries, '2027-02-01')).toBe(83);
  });
  it('vor dem ersten Eintrag: frühester Wert', () => {
    expect(bodyweightAt(entries, '2026-11-01')).toBe(81);
  });
  it('ohne Einträge: null', () => {
    expect(bodyweightAt([], '2026-11-01')).toBeNull();
  });
});

describe('1RM nach Epley', () => {
  it('Gewicht × (1 + Wdh./30)', () => {
    expect(epley1RM(100, 8)).toBe(126.67);
    expect(epley1RM(101, 6)).toBe(121.2);
  });
  it('ohne Wiederholungen keine Schätzung', () => {
    expect(epley1RM(100, 0)).toBeNull();
  });
});
