import { describe, expect, it } from 'vitest';
import { backupFileName, backupReminder, claudeText, daysAgoText, setsText, toCsv } from './report';
import type { Session, SessionExercise, SetEntry } from './types';

let n = 0;
const set = (w: number, r: number, kind: SetEntry['kind'] = 'work', done = true): SetEntry => ({
  id: `s${n++}`,
  kind,
  weightKg: w,
  reps: r,
  done,
  doneAt: 1,
});

function ex(name: string, sets: SetEntry[], extra: Partial<SessionExercise> = {}): SessionExercise {
  return {
    key: name,
    exerciseId: name,
    name,
    loadType: 'weight',
    countsBodyweight: false,
    perSide: false,
    muscles: ['Rücken'],
    target: { sets: 3, repMin: 6, repMax: 8, restSec: 90, stepKg: 2.5 },
    alternatives: [],
    skipped: false,
    swappedFrom: null,
    sets,
    ...extra,
  };
}

const pullUps = ex('Weighted Klimmzüge', [set(0, 6, 'warmup'), set(15, 8), set(15, 8), set(17.5, 7), set(20, 5, 'work', false)], {
  loadType: 'added',
  countsBodyweight: true,
});

const session: Session = {
  id: 'a',
  templateId: 'pull',
  name: 'Rücken / Bizeps / Bauch',
  isBonus: false,
  date: '2026-12-08',
  startedAt: Date.parse('2026-12-08T18:00:00+01:00'),
  finishedAt: Date.parse('2026-12-08T18:58:00+01:00'),
  status: 'done',
  bodyweightKg: 81,
  slotWeek: null,
  slotKey: null,
  exercises: [pullUps, ex('T-Bar-Rudern', [set(40, 8), set(40, 8), set(40, 8)]), ex('Cable Crunch', [], { skipped: true })],
  exerciseIds: [],
  restTimer: null,
  activeSetId: null,
  note: 'Schulter etwas müde',
};

describe('Text für Claude', () => {
  const text = claudeText({
    today: '2026-12-15',
    sessions: [session, { ...session, id: 'old', date: '2026-11-01' }],
    runLogs: [{ runId: '2026-12-17', date: '2026-12-17', done: true, km: 5, durationSec: 2000, updatedAt: 1 }],
    bodyweights: [{ id: 'b', date: '2026-12-01', kg: 81 }],
  });

  it('enthält Zeitraum, Ziel und Körpergewicht', () => {
    expect(text).toContain('letzten 4 Wochen (18.11.2026 bis 15.12.2026)');
    expect(text).toContain('Halbmarathon am 02.05.2027 in 1:45:00 (noch 138 Tage)');
    expect(text).toContain('Körpergewicht aktuell: 81 kg');
  });

  it('Sätze zusammengefasst, Aufwärmen getrennt, nicht abgehakte fehlen', () => {
    expect(text).toContain('Di 08.12.2026 · Rücken / Bizeps / Bauch · 58 min · Körpergewicht 81 kg');
    expect(text).toContain('- Weighted Klimmzüge: Aufwärmen +0 kg × 6 | +15 kg × 8, 8 | +17,5 kg × 7 (gesamt bis 98,5 kg mit Körpergewicht)');
    expect(text).toContain('- T-Bar-Rudern: 40 kg × 8, 8, 8');
    expect(text).toContain('- Cable Crunch: ausgelassen');
    expect(text).toContain('Notiz: Schulter etwas müde');
    expect(text).not.toContain('× 5');
  });

  it('nur die letzten 4 Wochen', () => {
    expect(text).toContain('KRAFTTRAINING (1 Trainings)');
    expect(text).not.toContain('01.11.2026');
  });

  it('zukünftige Läufe stehen nicht drin', () => {
    expect(text).not.toContain('17.12.2026');
  });

  it('setsText', () => {
    expect(setsText(pullUps, pullUps.sets.filter((s) => s.kind === 'work' && s.done))).toBe('+15 kg × 8, 8 | +17,5 kg × 7');
  });
});

describe('CSV', () => {
  const csv = toCsv([session], [{ runId: '2026-12-17', date: '2026-12-17', done: true, km: 5.2, durationSec: 2000, updatedAt: 1 }]);
  const lines = csv.replace('﻿', '').trim().split('\r\n');

  it('Kopfzeile, Dezimalkomma, Semikolon', () => {
    expect(csv.startsWith('﻿')).toBe(true);
    expect(lines[0]).toBe('Datum;Art;Einheit;Übung;Satz;Satzart;Gewicht kg;Gewicht ist;Körpergewicht kg;Gesamt kg;Wdh.;je Seite;Lauf km;Lauf Zeit');
    expect(lines[1]).toBe('08.12.2026;Kraft;Rücken / Bizeps / Bauch;Weighted Klimmzüge;1;Aufwärmen;0;Zusatz;81;81;6;;;');
    expect(lines).toContain('08.12.2026;Kraft;Rücken / Bizeps / Bauch;Weighted Klimmzüge;4;Arbeit;17,5;Zusatz;81;98,5;7;;;');
    expect(lines[lines.length - 1]).toBe('17.12.2026;Lauf;5 km locker;;;;;;;;;;5,2;33:20');
  });

  it('nur abgehakte Sätze', () => {
    expect(lines.filter((l) => l.includes('Kraft'))).toHaveLength(7);
  });

  it('Sonderzeichen werden geschützt', () => {
    const s2 = { ...session, name: 'Test; "A"' };
    expect(toCsv([s2], [])).toContain('"Test; ""A"""');
  });

  it('Dateinamen', () => {
    expect(backupFileName('2026-12-15', 'json')).toBe('training-sicherung-2026-12-15.json');
  });
});

describe('Erinnerung an die Sicherung', () => {
  const day = (d: string, t = '12:00') => Date.parse(`${d}T${t}:00+01:00`);
  it('erst nach 14 Tagen, nur mit Trainings', () => {
    const base = { createdAt: day('2026-11-01'), hasData: true };
    expect(backupReminder({ ...base, lastBackupAt: day('2026-12-02'), now: day('2026-12-15') })).toBeNull();
    expect(backupReminder({ ...base, lastBackupAt: day('2026-12-01', '23:30'), now: day('2026-12-15', '00:10') })).toEqual({
      days: 14,
      never: false,
    });
    expect(backupReminder({ ...base, lastBackupAt: null, now: day('2026-12-15') })).toEqual({ days: 44, never: true });
    expect(backupReminder({ ...base, hasData: false, lastBackupAt: null, now: day('2026-12-15') })).toBeNull();
  });
  it('Text', () => {
    expect(daysAgoText(0)).toBe('heute');
    expect(daysAgoText(1)).toBe('gestern');
    expect(daysAgoText(16)).toBe('vor 16 Tagen');
  });
});
