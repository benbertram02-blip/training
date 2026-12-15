import { describe, expect, it } from 'vitest';
import { SEED_TEMPLATES } from './seed';
import type { RunLog, Session, Template } from './types';
import {
  addExtra,
  applyMove,
  applyPermanent,
  isEmptyWeekPlan,
  previewMove,
  removeExtra,
  bonusNeighbourHint,
  conflictsAt,
  emptyWeekPlan,
  legsBeforeRunHints,
  resetWeek,
  resolveWeek,
  setSkipped,
  type ResolveInput,
  type WeekItem,
} from './week';

const W = '2026-12-14'; // Montag
const NEXT = '2026-12-21';

function resolve(partial: Partial<ResolveInput> = {}): WeekItem[] {
  return resolveWeek({
    weekStart: W,
    today: W,
    templates: SEED_TEMPLATES,
    weekPlan: null,
    sessions: [],
    runLogs: [],
    ...partial,
  });
}

const at = (items: WeekItem[], key: string) => items.find((i) => i.key === key)!;

function session(partial: Partial<Session>): Session {
  return {
    id: 's1',
    templateId: 'pull',
    name: 'Rücken',
    isBonus: false,
    date: '2026-12-15',
    startedAt: 0,
    finishedAt: 1,
    status: 'done',
    bodyweightKg: 81,
    slotWeek: W,
    slotKey: 't:pull',
    exercises: [],
    exerciseIds: [],
    restTimer: null,
    activeSetId: null,
    note: '',
    ...partial,
  };
}

describe('Grundplan', () => {
  it('Woche ab 14.12.2026: Mo Brust, Di Rücken, Fr Beine, Do + So Lauf', () => {
    const items = resolve();
    expect(items.map((i) => [i.key, i.date])).toEqual([
      ['t:push', '2026-12-14'],
      ['t:pull', '2026-12-15'],
      ['r:2026-12-17', '2026-12-17'],
      ['t:legs', '2026-12-18'],
      ['r:2026-12-20', '2026-12-20'],
    ]);
    expect(items.every((i) => i.status === 'planned' && !i.moved)).toBe(true);
    expect(at(items, 'r:2026-12-17').run?.km).toBe(5);
  });

  it('Bonus-Einheit ist kein fester Termin', () => {
    expect(resolve().some((i) => i.templateId === 'bonus')).toBe(false);
  });

  it('nach dem Halbmarathon läuft nur der Kraftplan weiter', () => {
    const items = resolve({ weekStart: '2027-05-03', today: '2027-05-03' });
    expect(items.map((i) => i.kind)).toEqual(['strength', 'strength', 'strength']);
  });

  it('vergangene, nicht erledigte Termine gelten als ausgelassen', () => {
    const items = resolve({ today: '2026-12-16' });
    expect(at(items, 't:push').status).toBe('skipped');
    expect(at(items, 't:pull').status).toBe('skipped');
    expect(at(items, 't:legs').status).toBe('planned');
  });

  it('erledigtes Training zeigt den echten Tag', () => {
    const items = resolve({ sessions: [session({ date: '2026-12-16' })], today: '2026-12-17' });
    const pull = at(items, 't:pull');
    expect(pull.status).toBe('done');
    expect(pull.date).toBe('2026-12-16');
    expect(pull.moved).toBe(true);
  });

  it('laufendes Training hat Status "active"', () => {
    const items = resolve({ sessions: [session({ status: 'active', finishedAt: null })], today: '2026-12-15' });
    expect(at(items, 't:pull').status).toBe('active');
  });

  it('Bonus-Training erscheint an seinem Tag', () => {
    const bonus = session({ id: 'b', templateId: 'bonus', isBonus: true, slotKey: null, slotWeek: null, date: '2026-12-19' });
    const items = resolve({ sessions: [bonus] });
    const x = at(items, 'x:b');
    expect(x.date).toBe('2026-12-19');
    expect(x.isBonus).toBe(true);
    expect(x.status).toBe('done');
  });

  it('abgehakter Lauf ist erledigt', () => {
    const log: RunLog = { runId: '2026-12-17', date: '2026-12-17', done: true, km: 5.2, durationSec: 2100, updatedAt: 1 };
    expect(at(resolve({ runLogs: [log] }), 'r:2026-12-17').status).toBe('done');
  });
});

describe('Verschieben', () => {
  it('Rücken von Dienstag auf Mittwoch, Folgewoche unverändert', () => {
    const items = resolve();
    const plan = applyMove(emptyWeekPlan(W), items, 't:pull', '2026-12-16', 'move');
    expect(plan.moves).toEqual({ 't:pull': '2026-12-16' });

    const after = resolve({ weekPlan: plan });
    expect(at(after, 't:pull').date).toBe('2026-12-16');
    expect(at(after, 't:pull').moved).toBe(true);
    expect(at(after, 't:pull').status).toBe('planned');

    // Folgewoche: kein Plan für diese Woche → Grundplan
    const next = resolveWeek({ weekStart: NEXT, today: W, templates: SEED_TEMPLATES, weekPlan: null, sessions: [], runLogs: [] });
    expect(at(next, 't:pull').date).toBe('2026-12-22');
    expect(at(next, 't:pull').moved).toBe(false);
  });

  it('belegter Tag wird erkannt', () => {
    const items = resolve();
    expect(conflictsAt(items, 't:pull', '2026-12-14').map((i) => i.key)).toEqual(['t:push']);
    expect(conflictsAt(items, 't:pull', '2026-12-16')).toEqual([]);
    // Lauf am Donnerstag blockiert Krafttraining nicht
    expect(conflictsAt(items, 't:pull', '2026-12-17')).toEqual([]);
  });

  it('belegter Tag: Tauschen', () => {
    const items = resolve();
    const plan = applyMove(emptyWeekPlan(W), items, 't:pull', '2026-12-14', 'swap');
    const after = resolve({ weekPlan: plan });
    expect(at(after, 't:pull').date).toBe('2026-12-14');
    expect(at(after, 't:push').date).toBe('2026-12-15');
  });

  it('belegter Tag: beides an diesem Tag', () => {
    const items = resolve();
    const plan = applyMove(emptyWeekPlan(W), items, 't:pull', '2026-12-14', 'both');
    const after = resolve({ weekPlan: plan });
    expect(at(after, 't:pull').date).toBe('2026-12-14');
    expect(at(after, 't:push').date).toBe('2026-12-14');
  });

  it('zurück auf den Originaltag entfernt die Verschiebung', () => {
    const items = resolve();
    const moved = applyMove(emptyWeekPlan(W), items, 't:pull', '2026-12-16', 'move');
    const back = applyMove(moved, resolve({ weekPlan: moved }), 't:pull', '2026-12-15', 'move');
    expect(back.moves).toEqual({});
  });

  it('Läufe sind verschiebbar', () => {
    const items = resolve();
    const plan = applyMove(emptyWeekPlan(W), items, 'r:2026-12-20', '2026-12-19', 'move');
    expect(at(resolve({ weekPlan: plan }), 'r:2026-12-20').date).toBe('2026-12-19');
  });

  it('nur innerhalb der Woche', () => {
    expect(() => applyMove(emptyWeekPlan(W), resolve(), 't:pull', '2026-12-22', 'move')).toThrow();
  });

  it('erledigte Trainings werden nicht verschoben', () => {
    const items = resolve({ sessions: [session({})], today: '2026-12-15' });
    const plan = applyMove(emptyWeekPlan(W), items, 't:pull', '2026-12-16', 'move');
    expect(plan.moves).toEqual({});
  });

  it('Woche zurücksetzen entfernt nur Verschiebungen, nie Trainings', () => {
    const items = resolve();
    let plan = applyMove(emptyWeekPlan(W), items, 't:pull', '2026-12-16', 'move');
    plan = setSkipped(plan, 't:legs', true);
    const sessions = [session({ id: 'done-push', slotKey: 't:push', date: '2026-12-14' })];
    const reset = resetWeek(plan);
    expect(reset).toEqual(emptyWeekPlan(W));
    const after = resolve({ weekPlan: reset, sessions });
    expect(at(after, 't:pull').date).toBe('2026-12-15');
    expect(at(after, 't:legs').status).toBe('planned');
    expect(at(after, 't:push').status).toBe('done');
  });

  it('Dauerhaft ändern gilt ab dieser Woche, frühere Wochen bleiben', () => {
    const pull = SEED_TEMPLATES.find((t) => t.id === 'pull')!;
    const changed = applyPermanent(pull, W, 3);
    const templates: Template[] = SEED_TEMPLATES.map((t) => (t.id === 'pull' ? changed : t));
    const r = (weekStart: string) =>
      resolveWeek({ weekStart, today: '2026-01-01', templates, weekPlan: null, sessions: [], runLogs: [] });
    expect(at(r(W), 't:pull').date).toBe('2026-12-16');
    expect(at(r(NEXT), 't:pull').date).toBe('2026-12-23');
    expect(at(r('2026-12-07'), 't:pull').date).toBe('2026-12-08');
  });

  it('Auslassen markiert als ausgelassen', () => {
    const plan = setSkipped(emptyWeekPlan(W), 't:legs', true);
    expect(at(resolve({ weekPlan: plan }), 't:legs').status).toBe('skipped');
  });
});

describe('Hinweise', () => {
  it('Beine am Freitag: kein Hinweis', () => {
    expect(legsBeforeRunHints(resolve())).toEqual([]);
  });

  it('Beine am Samstag vor dem Sonntagslauf: Hinweis', () => {
    const plan = applyMove(emptyWeekPlan(W), resolve(), 't:legs', '2026-12-19', 'move');
    const hints = legsBeforeRunHints(resolve({ weekPlan: plan }));
    expect(hints).toHaveLength(1);
    expect(hints[0]!.text).toContain('Sonntag');
  });

  it('Beine am Mittwoch vor dem Donnerstagslauf: Hinweis', () => {
    const plan = applyMove(emptyWeekPlan(W), resolve(), 't:legs', '2026-12-16', 'move');
    expect(legsBeforeRunHints(resolve({ weekPlan: plan }))[0]!.text).toContain('Donnerstag');
  });

  it('optionaler Dienstagslauf löst keinen Hinweis aus', () => {
    const w = '2027-02-01';
    const items = resolveWeek({ weekStart: w, today: w, templates: SEED_TEMPLATES, weekPlan: null, sessions: [], runLogs: [] });
    const plan = applyMove(emptyWeekPlan(w), items, 't:legs', '2027-02-01', 'both');
    const after = resolveWeek({ weekStart: w, today: w, templates: SEED_TEMPLATES, weekPlan: plan, sessions: [], runLogs: [] });
    expect(legsBeforeRunHints(after)).toEqual([]);
  });

  it('Bonus direkt nach Rücken: Hinweis, aber kein Verbot', () => {
    const hint = bonusNeighbourHint('2026-12-16', resolve());
    expect(hint).toContain('Rücken (Di)');
  });

  it('Bonus am Freitag: kein Hinweis', () => {
    expect(bonusNeighbourHint('2026-12-18', resolve())).toBeNull();
  });

  it('Bonus am Sonntag vor Brust am Montag der Folgewoche', () => {
    const next = resolveWeek({ weekStart: NEXT, today: W, templates: SEED_TEMPLATES, weekPlan: null, sessions: [], runLogs: [] });
    expect(bonusNeighbourHint('2026-12-20', [...resolve(), ...next])).toContain('Brust (Mo)');
  });
});

describe('Bonus einplanen', () => {
  const plan = addExtra(emptyWeekPlan(W), { key: 'b:1', templateId: 'bonus', date: '2026-12-16' });

  it('erscheint als Bonus am gewählten Tag', () => {
    const b = at(resolve({ weekPlan: plan }), 'b:1');
    expect(b.date).toBe('2026-12-16');
    expect(b.isBonus).toBe(true);
    expect(b.status).toBe('planned');
    expect(b.shortTitle).toBe('Bonus');
  });

  it('Hinweis: Mi direkt nach Rücken (Di)', () => {
    expect(bonusNeighbourHint('2026-12-16', resolve({ weekPlan: plan }))).toContain('direkt nach Rücken (Di)');
  });

  it('lässt sich verschieben und tauschen', () => {
    const items = resolve({ weekPlan: plan });
    const moved = applyMove(plan, items, 'b:1', '2026-12-19', 'move');
    expect(at(resolve({ weekPlan: moved }), 'b:1').date).toBe('2026-12-19');
    // Tauschen mit Rücken: Rücken auf Mi, Bonus auf Di
    const swapped = applyMove(plan, items, 't:pull', '2026-12-16', 'swap');
    const after = resolve({ weekPlan: swapped });
    expect(at(after, 't:pull').date).toBe('2026-12-16');
    expect(at(after, 'b:1').date).toBe('2026-12-15');
  });

  it('nur innerhalb der Woche', () => {
    expect(() => addExtra(emptyWeekPlan(W), { key: 'b:2', templateId: 'bonus', date: NEXT })).toThrow();
  });

  it('erledigter Bonus bleibt sichtbar, auch wenn die Planung entfernt wird', () => {
    const done = session({ id: 'bx', templateId: 'bonus', isBonus: true, date: '2026-12-16', slotKey: 'b:1' });
    const withPlan = resolve({ weekPlan: plan, sessions: [done] });
    expect(at(withPlan, 'b:1').status).toBe('done');
    const removed = resolve({ weekPlan: removeExtra(plan, 'b:1'), sessions: [done] });
    expect(removed.find((i) => i.sessionId === 'bx')?.date).toBe('2026-12-16');
  });

  it('leerer Plan wird erkannt', () => {
    expect(isEmptyWeekPlan(emptyWeekPlan(W))).toBe(true);
    expect(isEmptyWeekPlan(plan)).toBe(false);
    expect(isEmptyWeekPlan(removeExtra(plan, 'b:1'))).toBe(true);
  });
});

describe('Eingetragenes verschwindet nie', () => {
  it('Training, dessen Einheit diese Woche keinen Tag mehr hat, wird trotzdem gezeigt', () => {
    const templates = SEED_TEMPLATES.map((t) =>
      t.id === 'pull' ? { ...t, schedule: [...t.schedule, { fromWeek: W, weekday: null }] } : t,
    );
    const done = session({ id: 'p1', date: '2026-12-15' });
    const items = resolve({ templates, sessions: [done] });
    expect(items.find((i) => i.sessionId === 'p1')?.status).toBe('done');
  });

  it('Tauschen hebt "ausgelassen" bei beiden auf', () => {
    let plan = setSkipped(emptyWeekPlan(W), 't:legs', true);
    const items = resolve({ weekPlan: plan });
    plan = applyMove(plan, items, 't:pull', '2026-12-18', 'swap');
    const after = resolve({ weekPlan: plan });
    expect(at(after, 't:legs').status).toBe('planned');
    expect(at(after, 't:legs').date).toBe('2026-12-15');
  });
});

describe('Vorschau beim Verschieben', () => {
  it('Beine auf Mi: Hinweis vor dem Lauf am Donnerstag erscheint schon vorher', () => {
    const items = resolve();
    expect(legsBeforeRunHints(items)).toEqual([]);
    const preview = previewMove(items, 't:legs', '2026-12-16', 'move');
    expect(legsBeforeRunHints(preview).map((h) => h.text)).toEqual(['Beintraining direkt vor dem Lauf am Donnerstag.']);
  });
  it('Tauschen verschiebt beide', () => {
    const preview = previewMove(resolve(), 't:pull', '2026-12-18', 'swap');
    expect(at(preview, 't:legs').date).toBe('2026-12-15');
    expect(at(preview, 't:pull').date).toBe('2026-12-18');
  });
});
