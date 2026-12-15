import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { completeSet, updateSet } from '../domain/session';
import type { Session } from '../domain/types';
import { applyMove } from '../domain/week';
import type { AppDB } from './db';
import {
  addBodyweight,
  createPastSession,
  deleteSession,
  discardSession,
  finishEdit,
  moveItem,
  planExtra,
  resetWeekPlan,
  skipItem,
  finishSession,
  getSettings,
  getWeekPlan,
  lastExerciseLog,
  loadWeek,
  mutateSession,
  saveWeekPlan,
  setRunDone,
  startSession,
} from './repo';
import { dropDb, freshDb } from './testing';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});
afterEach(async () => {
  await dropDb(db);
});

/** Alle Sätze einer Übung mit Werten füllen und abhaken. */
async function doExercise(id: string, exerciseId: string, weight: number, reps: number, now: number) {
  await mutateSession(db, id, (s) => {
    let cur: Session = s;
    for (const ex of cur.exercises.filter((e) => e.exerciseId === exerciseId)) {
      for (const set of ex.sets) {
        cur = updateSet(cur, set.id, { weightKg: weight, reps });
        cur = completeSet(cur, set.id, now);
      }
    }
    return cur;
  });
}

describe('Startdaten', () => {
  it('Plan und Übungen werden beim ersten Start angelegt', async () => {
    expect(await db.templates.count()).toBe(4);
    expect(await db.exercises.count()).toBe(18);
    const s = await getSettings(db);
    expect(s.theme).toBe('dark');
    expect(s.onboardingDone).toBe(false);
  });
});

describe('Training', () => {
  it('Doppeltippen auf "Training starten" erzeugt nur ein Training', async () => {
    const input = { templateId: 'pull', date: '2026-12-15', slotWeek: '2026-12-14', slotKey: 't:pull', now: 1 };
    const [a, b] = await Promise.all([startSession(db, input), startSession(db, input)]);
    expect(a).toBe(b);
    expect(await db.sessions.count()).toBe(1);
  });

  it('jede Eingabe ist sofort gespeichert und übersteht einen Neustart', async () => {
    const id = await startSession(db, { templateId: 'pull', date: '2026-12-15', slotWeek: null, slotKey: null, now: 1 });
    const s = (await db.sessions.get(id))!;
    const setId = s.exercises[1]!.sets[1]!.id;
    await mutateSession(db, id, (x) => updateSet(x, setId, { weightKg: 42.5, reps: 7 }));
    await mutateSession(db, id, (x) => completeSet(x, setId, 5000));

    // "App schließen und neu öffnen"
    const name = db.name;
    db.close();
    const { AppDB } = await import('./db');
    db = new AppDB(name);
    const reopened = (await db.sessions.get(id))!;
    const set = reopened.exercises[1]!.sets[1]!;
    expect([set.weightKg, set.reps, set.done]).toEqual([42.5, 7, true]);
    expect(reopened.status).toBe('active');
    expect(reopened.restTimer?.endsAt).toBe(5000 + 150_000);
    expect(reopened.activeSetId).toBe(reopened.exercises[1]!.sets[2]!.id);
  });

  it('Bonus-Einheit landet im selben Übungsverlauf', async () => {
    await addBodyweight(db, 81, '2026-12-01');
    const bonus = await startSession(db, { templateId: 'bonus', date: '2026-12-17', slotWeek: null, slotKey: null, now: 100 });
    await doExercise(bonus, 'klimmzuege', 17.5, 8, 200);
    await finishSession(db, bonus, 300);

    const last = await lastExerciseLog(db, 'klimmzuege');
    expect(last?.session.id).toBe(bonus);

    // Dienstags-Rücken übernimmt die Werte aus der Bonus-Einheit
    const pull = await startSession(db, { templateId: 'pull', date: '2026-12-22', slotWeek: '2026-12-21', slotKey: 't:pull', now: 1000 });
    const s = (await db.sessions.get(pull))!;
    const klimm = s.exercises.find((e) => e.exerciseId === 'klimmzuege')!;
    expect(klimm.sets.filter((x) => x.kind === 'work').map((x) => x.weightKg)).toEqual([17.5, 17.5, 17.5]);
  });

  it('Bonus-Einheit geht an jedem Wochentag', async () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
    for (const [i, date] of days.entries()) {
      const id = await startSession(db, { templateId: 'bonus', date, slotWeek: null, slotKey: null, now: i * 10 });
      await doExercise(id, 'dips', 10, 8, i * 10 + 1);
      await finishSession(db, id, i * 10 + 2);
    }
    const items = await loadWeek(db, '2026-12-14', '2026-12-14');
    expect(items.filter((i) => i.isBonus).map((i) => i.date)).toEqual(days);
  });

  it('Körpergewicht: alte Einheiten behalten ihr Gewicht', async () => {
    await addBodyweight(db, 81, '2026-12-01');
    const id = await startSession(db, { templateId: 'push', date: '2026-12-14', slotWeek: '2026-12-14', slotKey: 't:push', now: 1 });
    await doExercise(id, 'dips', 20, 8, 2);
    await finishSession(db, id, 3);
    expect((await db.sessions.get(id))!.bodyweightKg).toBe(81);

    await addBodyweight(db, 84, '2026-12-20');
    expect((await db.sessions.get(id))!.bodyweightKg).toBe(81);

    const next = await startSession(db, { templateId: 'push', date: '2026-12-21', slotWeek: '2026-12-21', slotKey: 't:push', now: 10 });
    expect((await db.sessions.get(next))!.bodyweightKg).toBe(84);
  });

  it('Körpergewicht: am selben Tag ersetzt der neue Wert den alten', async () => {
    await addBodyweight(db, 81, '2026-12-01');
    await addBodyweight(db, 82, '2026-12-01');
    expect(await db.bodyweights.count()).toBe(1);
  });

  it('Verwerfen löscht nur laufende Trainings', async () => {
    const id = await startSession(db, { templateId: 'push', date: '2026-12-14', slotWeek: null, slotKey: null, now: 1 });
    await finishSession(db, id, 2);
    await discardSession(db, id);
    expect(await db.sessions.count()).toBe(1);
  });

  it('erledigtes Training erscheint als erledigt in der Woche', async () => {
    const id = await startSession(db, { templateId: 'pull', date: '2026-12-15', slotWeek: '2026-12-14', slotKey: 't:pull', now: 1 });
    await doExercise(id, 'klimmzuege', 10, 8, 2);
    await finishSession(db, id, 3);
    const items = await loadWeek(db, '2026-12-14', '2026-12-16');
    expect(items.find((i) => i.key === 't:pull')?.status).toBe('done');
    expect(items.find((i) => i.key === 't:push')?.status).toBe('skipped');
  });
});

describe('Woche speichern', () => {
  it('Verschiebung bleibt gespeichert, Folgewoche unberührt', async () => {
    const items = await loadWeek(db, '2026-12-14', '2026-12-14');
    await saveWeekPlan(db, applyMove(await getWeekPlan(db, '2026-12-14'), items, 't:pull', '2026-12-16', 'move'));
    const after = await loadWeek(db, '2026-12-14', '2026-12-14');
    expect(after.find((i) => i.key === 't:pull')?.date).toBe('2026-12-16');
    const next = await loadWeek(db, '2026-12-21', '2026-12-14');
    expect(next.find((i) => i.key === 't:pull')?.date).toBe('2026-12-22');
  });

  it('Lauf abhaken', async () => {
    await setRunDone(db, '2026-12-17', true, '2026-12-17', 1);
    const items = await loadWeek(db, '2026-12-14', '2026-12-18');
    expect(items.find((i) => i.key === 'r:2026-12-17')?.status).toBe('done');
  });
});

describe('Woche anpassen', () => {
  const W = '2026-12-14';
  const NEXT = '2026-12-21';
  const TODAY = '2026-12-14';

  it('Rücken Di → Mi, Mi ist frei: nur diese Woche, Folgewoche unverändert', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 't:pull', toDate: '2026-12-16', mode: 'move', permanent: false });
    const items = await loadWeek(db, W, TODAY);
    const pull = items.find((i) => i.key === 't:pull')!;
    expect(pull.date).toBe('2026-12-16');
    expect(pull.moved).toBe(true);
    const next = await loadWeek(db, NEXT, TODAY);
    expect(next.find((i) => i.key === 't:pull')!.date).toBe('2026-12-22');
  });

  it('Rücken Di → Fr (belegt mit Beine): Tauschen', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 't:pull', toDate: '2026-12-18', mode: 'swap', permanent: false });
    const items = await loadWeek(db, W, TODAY);
    expect(items.find((i) => i.key === 't:pull')!.date).toBe('2026-12-18');
    expect(items.find((i) => i.key === 't:legs')!.date).toBe('2026-12-15');
    const next = await loadWeek(db, NEXT, TODAY);
    expect(next.find((i) => i.key === 't:pull')!.date).toBe('2026-12-22');
    expect(next.find((i) => i.key === 't:legs')!.date).toBe('2026-12-25');
  });

  it('Rücken Di → Fr (belegt): Beides an diesem Tag', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 't:pull', toDate: '2026-12-18', mode: 'both', permanent: false });
    const items = await loadWeek(db, W, TODAY);
    expect(items.filter((i) => i.date === '2026-12-18' && i.kind === 'strength').map((i) => i.key).sort()).toEqual([
      't:legs',
      't:pull',
    ]);
  });

  it('Dauerhaft: ab dieser Woche Mittwoch, Vorwoche bleibt Dienstag', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 't:pull', toDate: '2026-12-16', mode: 'move', permanent: true });
    expect((await getWeekPlan(db, W)).moves).toEqual({});
    expect((await loadWeek(db, W, TODAY)).find((i) => i.key === 't:pull')!.date).toBe('2026-12-16');
    expect((await loadWeek(db, NEXT, TODAY)).find((i) => i.key === 't:pull')!.date).toBe('2026-12-23');
    expect((await loadWeek(db, '2026-12-07', TODAY)).find((i) => i.key === 't:pull')!.date).toBe('2026-12-08');
  });

  it('Dauerhaft tauschen ändert beide Einheiten', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 't:pull', toDate: '2026-12-18', mode: 'swap', permanent: true });
    const next = await loadWeek(db, NEXT, TODAY);
    expect(next.find((i) => i.key === 't:pull')!.date).toBe('2026-12-25');
    expect(next.find((i) => i.key === 't:legs')!.date).toBe('2026-12-22');
  });

  it('Lauf verschieben', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 'r:2026-12-17', toDate: '2026-12-16', mode: 'move', permanent: false });
    expect((await loadWeek(db, W, TODAY)).find((i) => i.key === 'r:2026-12-17')!.date).toBe('2026-12-16');
  });

  it('Woche zurücksetzen entfernt nur Verschiebungen, nie Trainings', async () => {
    await moveItem(db, { weekStart: W, today: TODAY, key: 't:pull', toDate: '2026-12-16', mode: 'move', permanent: false });
    await skipItem(db, W, TODAY, 't:legs', true);
    const id = await startSession(db, { templateId: 'push', date: TODAY, slotWeek: W, slotKey: 't:push', now: 1 });
    await finishSession(db, id, 2);
    await resetWeekPlan(db, W);
    const items = await loadWeek(db, W, TODAY);
    expect(items.find((i) => i.key === 't:pull')!.date).toBe('2026-12-15');
    expect(items.find((i) => i.key === 't:legs')!.status).toBe('planned');
    expect(items.find((i) => i.key === 't:push')!.status).toBe('done');
    expect(await db.sessions.count()).toBe(1);
  });

  it('Bonus einplanen und mit Termin starten', async () => {
    await planExtra(db, W, TODAY, 'bonus', '2026-12-16', () => 'x1');
    const items = await loadWeek(db, W, TODAY);
    const b = items.find((i) => i.key === 'b:x1')!;
    expect(b.date).toBe('2026-12-16');
    const id = await startSession(db, { templateId: 'bonus', date: '2026-12-16', slotWeek: W, slotKey: 'b:x1', now: 5 });
    await finishSession(db, id, 6);
    const after = await loadWeek(db, W, '2026-12-16');
    expect(after.find((i) => i.key === 'b:x1')!.status).toBe('done');
  });
});

describe('Nachtragen und Bearbeiten', () => {
  it('vergessenes Training nachtragen: erscheint als erledigt, offene Sätze fallen beim Abschließen weg', async () => {
    const id = await createPastSession(db, { templateId: 'pull', date: '2026-12-08', slotWeek: '2026-12-07', slotKey: 't:pull' });
    const again = await createPastSession(db, { templateId: 'pull', date: '2026-12-08', slotWeek: '2026-12-07', slotKey: 't:pull' });
    expect(again).toBe(id);
    let s = (await db.sessions.get(id))!;
    expect(s.status).toBe('done');
    expect(s.startedAt).toBe(s.finishedAt);
    await doExercise(id, 'klimmzuege', 15, 8, s.startedAt);
    const edited = await finishEdit(db, id);
    s = (await db.sessions.get(id))!;
    expect(edited?.exercises.find((e) => e.exerciseId === 'tbar-rudern')!.sets).toEqual([]);
    expect(s.exercises.find((e) => e.exerciseId === 'klimmzuege')!.sets.every((x) => x.done)).toBe(true);
    expect(s.restTimer).toBeNull();
    const week = await loadWeek(db, '2026-12-07', '2026-12-15');
    expect(week.find((i) => i.key === 't:pull')!.status).toBe('done');
  });

  it('"Letztes Mal" beim Bearbeiten: nur Trainings davor', async () => {
    const first = await createPastSession(db, { templateId: 'pull', date: '2026-12-01', slotWeek: null, slotKey: null });
    const f = (await db.sessions.get(first))!;
    await doExercise(first, 'klimmzuege', 10, 8, f.startedAt);
    await finishEdit(db, first);
    const later = await startSession(db, { templateId: 'pull', date: '2026-12-15', slotWeek: null, slotKey: null, now: Date.parse('2026-12-15T17:00:00+01:00') });
    await doExercise(later, 'klimmzuege', 20, 8, 1);
    await finishSession(db, later, Date.parse('2026-12-15T18:00:00+01:00'));
    const between = await createPastSession(db, { templateId: 'pull', date: '2026-12-08', slotWeek: null, slotKey: null });
    const b = (await db.sessions.get(between))!;
    const kz = b.exercises.find((e) => e.exerciseId === 'klimmzuege')!;
    expect(kz.sets.filter((x) => x.kind === 'work').map((x) => x.weightKg)).toEqual([10, 10, 10]);
    const last = await lastExerciseLog(db, 'klimmzuege', between, { date: b.date, startedAt: b.startedAt });
    expect(last?.session.id).toBe(first);
  });

  it('Training löschen', async () => {
    const id = await createPastSession(db, { templateId: 'legs', date: '2026-12-04', slotWeek: null, slotKey: null });
    await deleteSession(db, id);
    expect(await db.sessions.get(id)).toBeUndefined();
  });
});
