import { describe, expect, it } from 'vitest';
import { formatAdded, formatKg, parseDecimal, parseIntSafe, toInputValue } from './format';

describe('Zahlen', () => {
  it('liest Komma und Punkt', () => {
    expect(parseDecimal('62,5')).toBe(62.5);
    expect(parseDecimal('62.5')).toBe(62.5);
    expect(parseDecimal(' 60 ')).toBe(60);
    expect(parseDecimal('1,25')).toBe(1.25);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('6,2,5')).toBeNull();
  });

  it('schreibt kg mit Komma', () => {
    expect(formatKg(62.5)).toBe('62,5');
    expect(formatKg(101)).toBe('101');
    expect(formatKg(1.25)).toBe('1,25');
    expect(formatAdded(20)).toBe('+20');
    expect(formatAdded(0)).toBe('+0');
    expect(toInputValue(62.5)).toBe('62,5');
    expect(toInputValue(null)).toBe('');
  });

  it('liest ganze Wiederholungen', () => {
    expect(parseIntSafe('8')).toBe(8);
    expect(parseIntSafe('8,5')).toBeNull();
    expect(parseIntSafe('')).toBeNull();
  });
});

describe('Pace', () => {
  it('rundet ohne "4:60"', async () => {
    const { formatPace } = await import('./format');
    expect(formatPace(299.6)).toBe('5:00');
    expect(formatPace(298.6)).toBe('4:59');
    expect(formatPace(405)).toBe('6:45');
  });
});
