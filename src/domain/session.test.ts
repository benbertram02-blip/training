import { describe, expect, it } from "vitest";
import { SEED_EXERCISES, SEED_TEMPLATES } from "./seed";
import {
  addSet,
  adjustTimer,
  buildSessionExercise,
  completeSet,
  countOpenSets,
  finishSession,
  moveExercise,
  newSession,
  removeSet,
  restoreSet,
  setSkipped,
  stepSet,
  summarize,
  swapExercise,
  toggleSetKind,
  uncompleteSet,
  updateSet,
} from "./session";
import type { Session, SessionExercise } from "./types";

let counter = 0;
const makeId = () => `id${++counter}`;
const exById = new Map(SEED_EXERCISES.map((e) => [e.id, e]));
const push = SEED_TEMPLATES.find((t) => t.id === "push")!;

function build(
  lastByExercise: Record<string, SessionExercise> = {},
  now = 1_000_000,
): Session {
  const exercises = push.exercises.map((p) =>
    buildSessionExercise(
      p,
      exById.get(p.exerciseId)!,
      lastByExercise[p.exerciseId] ?? null,
      makeId,
    ),
  );
  return newSession({
    id: makeId(),
    templateId: "push",
    name: push.name,
    isBonus: false,
    date: "2026-12-14",
    now,
    bodyweightKg: 81,
    slotWeek: "2026-12-14",
    slotKey: "t:push",
    exercises,
  });
}

function fillAndComplete(
  s: Session,
  weight: number,
  reps: number,
  now: number,
): Session {
  let cur = s;
  for (const ex of cur.exercises) {
    for (const set of ex.sets) {
      cur = updateSet(cur, set.id, { weightKg: weight, reps });
      cur = completeSet(cur, set.id, now);
    }
  }
  return cur;
}

describe("Vorausfüllen", () => {
  it("ohne Verlauf: Aufwärm- und Arbeitssätze laut Plan, Zusatzgewicht startet bei 0", () => {
    const s = build();
    const bench = s.exercises[0]!;
    expect(bench.sets.map((x) => x.kind)).toEqual([
      "warmup",
      "warmup",
      "work",
      "work",
      "work",
    ]);
    expect(bench.sets[2]!.weightKg).toBeNull();
    const dips = s.exercises[1]!;
    expect(dips.loadType).toBe("added");
    expect(dips.sets.every((x) => x.weightKg === 0)).toBe(true);
    expect(s.activeSetId).toBe(bench.sets[0]!.id);
  });

  it("mit Verlauf: Werte vom letzten Mal, Satz für Satz", () => {
    let first = build();
    first = fillAndComplete(first, 60, 8, 2_000_000);
    first = updateSet(first, first.exercises[0]!.sets[4]!.id, { reps: 6 });
    const last = { "schraegbank-multipresse": first.exercises[0]! };
    const second = build(last);
    const work = second.exercises[0]!.sets.filter((x) => x.kind === "work");
    expect(work.map((x) => [x.weightKg, x.reps])).toEqual([
      [60, 8],
      [60, 8],
      [60, 6],
    ]);
    expect(work.every((x) => !x.done)).toBe(true);
  });
});

describe("Satz abhaken", () => {
  it("ein Tipp speichert den unveränderten, vorausgefüllten Satz", () => {
    let s = build();
    const setId = s.exercises[0]!.sets[2]!.id;
    s = updateSet(s, setId, { weightKg: 60, reps: 8 });
    const done = completeSet(s, setId, 5_000);
    const set = done.exercises[0]!.sets[2]!;
    expect(set.done).toBe(true);
    expect(set.doneAt).toBe(5_000);
    expect([set.weightKg, set.reps]).toEqual([60, 8]);
  });

  it("startet den Pausentimer mit Endzeitpunkt", () => {
    let s = build();
    const setId = s.exercises[0]!.sets[2]!.id;
    s = updateSet(s, setId, { weightKg: 60, reps: 8 });
    s = completeSet(s, setId, 10_000);
    expect(s.restTimer).toEqual({
      endsAt: 10_000 + 150_000,
      durationSec: 150,
      exerciseKey: s.exercises[0]!.key,
    });
  });

  it("Aufwärmsatz: kurze Pause", () => {
    let s = build();
    const setId = s.exercises[0]!.sets[0]!.id;
    s = updateSet(s, setId, { weightKg: 30, reps: 10 });
    s = completeSet(s, setId, 0);
    expect(s.restTimer?.durationSec).toBe(60);
  });

  it("Doppeltippen erzeugt nichts doppelt und ändert den Zeitpunkt nicht", () => {
    let s = build();
    const setId = s.exercises[0]!.sets[2]!.id;
    s = updateSet(s, setId, { weightKg: 60, reps: 8 });
    const once = completeSet(s, setId, 1_000);
    const twice = completeSet(once, setId, 1_200);
    expect(twice).toBe(once);
    expect(twice.exercises[0]!.sets).toHaveLength(5);
  });

  it("erstes Mal: leere Folgesätze übernehmen den abgehakten Satz", () => {
    let s = build();
    const work = s.exercises[0]!.sets.filter((x) => x.kind === "work");
    s = updateSet(s, work[0]!.id, { weightKg: 50, reps: 8 });
    s = completeSet(s, work[0]!.id, 1);
    const after = s.exercises[0]!.sets.filter((x) => x.kind === "work");
    expect(after.map((x) => [x.weightKg, x.reps])).toEqual([
      [50, 8],
      [50, 8],
      [50, 8],
    ]);
    // Aufwärmsätze bleiben unberührt
    expect(s.exercises[0]!.sets[0]!.reps).toBeNull();
  });

  it("vorausgefüllte Werte vom letzten Mal werden nicht überschrieben", () => {
    let first = build();
    first = fillAndComplete(first, 60, 8, 1);
    first = updateSet(first, first.exercises[0]!.sets[4]!.id, { reps: 6 });
    let s = build({ "schraegbank-multipresse": first.exercises[0]! });
    const work = s.exercises[0]!.sets.filter((x) => x.kind === "work");
    s = updateSet(s, work[0]!.id, { weightKg: 62.5 });
    s = completeSet(s, work[0]!.id, 2);
    expect(
      s.exercises[0]!.sets.filter((x) => x.kind === "work").map((x) => [
        x.weightKg,
        x.reps,
      ]),
    ).toEqual([
      [62.5, 8],
      [60, 8],
      [60, 6],
    ]);
  });

  it("ohne Werte wird nicht abgehakt", () => {
    const s = build();
    const setId = s.exercises[0]!.sets[2]!.id;
    expect(completeSet(s, setId, 1)).toBe(s);
  });

  it("springt zum nächsten offenen Satz", () => {
    let s = build();
    const sets = s.exercises[0]!.sets;
    s = updateSet(s, sets[0]!.id, { weightKg: 30, reps: 10 });
    s = completeSet(s, sets[0]!.id, 1);
    expect(s.activeSetId).toBe(sets[1]!.id);
  });

  it("Häkchen zurücknehmen", () => {
    let s = build();
    const id = s.exercises[0]!.sets[0]!.id;
    s = completeSet(updateSet(s, id, { weightKg: 30, reps: 10 }), id, 1);
    s = uncompleteSet(s, id);
    expect(s.exercises[0]!.sets[0]!.done).toBe(false);
  });

  it("Timer: +15 s und −15 s verschieben den Endzeitpunkt", () => {
    let s = build();
    const id = s.exercises[0]!.sets[2]!.id;
    s = completeSet(updateSet(s, id, { weightKg: 60, reps: 8 }), id, 0);
    s = adjustTimer(s, 15, 1_000);
    expect(s.restTimer?.endsAt).toBe(165_000);
    s = adjustTimer(s, -15, 1_000);
    s = adjustTimer(s, -15, 1_000);
    expect(s.restTimer?.endsAt).toBe(135_000);
  });
});

describe("+/- Tasten", () => {
  it("jeder Tipp zählt, auch schnell hintereinander", () => {
    let s = build();
    const id = s.exercises[0]!.sets[2]!.id;
    s = updateSet(s, id, { weightKg: 60, reps: 6 });
    s = stepSet(s, id, "weightKg", 2.5);
    s = stepSet(s, id, "weightKg", 2.5);
    s = stepSet(s, id, "reps", 1);
    s = stepSet(s, id, "reps", 1);
    expect([
      s.exercises[0]!.sets[2]!.weightKg,
      s.exercises[0]!.sets[2]!.reps,
    ]).toEqual([65, 8]);
  });

  it("leere Werte starten sinnvoll, nie unter 0", () => {
    let s = build();
    const id = s.exercises[0]!.sets[2]!.id;
    s = stepSet(s, id, "reps", 1);
    expect(s.exercises[0]!.sets[2]!.reps).toBe(6);
    s = stepSet(s, id, "weightKg", 2.5);
    expect(s.exercises[0]!.sets[2]!.weightKg).toBe(2.5);
    s = stepSet(s, id, "weightKg", -2.5);
    s = stepSet(s, id, "weightKg", -2.5);
    expect(s.exercises[0]!.sets[2]!.weightKg).toBe(0);
  });
});

describe("Sätze bearbeiten", () => {
  it("Satz hinzufügen übernimmt die letzten Werte", () => {
    let s = build();
    const ex = s.exercises[0]!;
    s = updateSet(s, ex.sets[4]!.id, { weightKg: 62.5, reps: 7 });
    const { session, setId } = addSet(s, ex.key, "work", makeId);
    const added = session.exercises[0]!.sets.find((x) => x.id === setId)!;
    expect(session.exercises[0]!.sets).toHaveLength(6);
    expect([added.weightKg, added.reps, added.kind]).toEqual([62.5, 7, "work"]);
  });

  it("Aufwärmsatz wird vor den Arbeitssätzen eingefügt", () => {
    const s = build();
    const ex = s.exercises[2]!; // Butterfly ohne Aufwärmsatz
    const { session } = addSet(s, ex.key, "warmup", makeId);
    expect(session.exercises[2]!.sets.map((x) => x.kind)).toEqual([
      "warmup",
      "work",
      "work",
      "work",
    ]);
  });

  it("Löschen lässt sich rückgängig machen", () => {
    const s = build();
    const target = s.exercises[0]!.sets[3]!;
    const { session, removed } = removeSet(s, target.id);
    expect(session.exercises[0]!.sets).toHaveLength(4);
    const restored = restoreSet(session, removed!);
    expect(restored.exercises[0]!.sets).toEqual(s.exercises[0]!.sets);
    // zweimal wiederherstellen erzeugt keine Kopie
    expect(restoreSet(restored, removed!).exercises[0]!.sets).toHaveLength(5);
  });

  it("Satztyp umschalten", () => {
    const s = build();
    const id = s.exercises[0]!.sets[2]!.id;
    expect(toggleSetKind(s, id).exercises[0]!.sets[2]!.kind).toBe("warmup");
  });

  it("Übung auslassen und umsortieren", () => {
    const s = build();
    const skipped = setSkipped(s, s.exercises[0]!.key, true);
    expect(skipped.exercises[0]!.skipped).toBe(true);
    expect(skipped.activeSetId).toBe(s.exercises[1]!.sets[0]!.id);
    const moved = moveExercise(s, s.exercises[1]!.key, -1);
    expect(moved.exercises[0]!.exerciseId).toBe("dips");
    expect(moveExercise(s, s.exercises[0]!.key, -1)).toBe(s);
  });

  it("Übung nur für heute tauschen", () => {
    const s = build();
    const bank = exById.get("bankdruecken")!;
    const swapped = swapExercise(s, s.exercises[0]!.key, bank, null, makeId);
    const ex = swapped.exercises[0]!;
    expect(ex.exerciseId).toBe("bankdruecken");
    expect(ex.swappedFrom).toBe("schraegbank-multipresse");
    expect(ex.sets.filter((x) => x.kind === "work")).toHaveLength(3);
    expect(swapped.exerciseIds).toContain("bankdruecken");
    expect(swapped.exerciseIds).not.toContain("schraegbank-multipresse");
  });
});

describe("Abschluss", () => {
  it("nicht abgehakte Sätze werden verworfen", () => {
    let s = build();
    const id = s.exercises[0]!.sets[2]!.id;
    s = completeSet(updateSet(s, id, { weightKg: 60, reps: 8 }), id, 100);
    expect(countOpenSets(s)).toBeGreaterThan(0);
    const done = finishSession(s, 200);
    expect(done.status).toBe("done");
    expect(done.finishedAt).toBe(200);
    expect(done.restTimer).toBeNull();
    expect(done.exercises.flatMap((e) => e.sets)).toHaveLength(1);
  });

  it("Dips: kein Bestwert nur weil das Körpergewicht gestiegen ist", () => {
    const dipsEx = (w: number): SessionExercise => ({
      key: "k",
      exerciseId: "dips",
      name: "Weighted Dips",
      loadType: "added",
      countsBodyweight: true,
      perSide: false,
      muscles: ["Brust"],
      target: { sets: 1, repMin: 6, repMax: 8, restSec: 90, stepKg: 2.5 },
      alternatives: [],
      skipped: false,
      swappedFrom: null,
      sets: [
        {
          id: `s${w}`,
          kind: "work",
          weightKg: w,
          reps: 8,
          done: true,
          doneAt: 1,
        },
      ],
    });
    const mk = (id: string, start: number, bw: number, w: number): Session =>
      finishSession(
        newSession({
          id,
          templateId: "bonus",
          name: "Bonus",
          isBonus: true,
          date: "2026-12-10",
          now: start,
          bodyweightKg: bw,
          slotWeek: null,
          slotKey: null,
          exercises: [dipsEx(w)],
        }),
        start + 1000,
      );
    const before = mk("a", 1_000, 81, 20);
    expect(summarize(mk("b", 5_000, 85, 20), [before]).records).toEqual([]);
    expect(summarize(mk("c", 9_000, 80, 22.5), [before]).records).toEqual([
      {
        exerciseId: "dips",
        name: "Weighted Dips",
        kind: "load",
        added: true,
        value: 22.5,
        previous: 20,
      },
    ]);
  });

  it("Zusammenfassung mit neuem Bestwert", () => {
    const first = finishSession(
      fillAndComplete(build(undefined, 1_000), 60, 8, 2_000),
      3_000,
    );
    const second0 = build(
      { "schraegbank-multipresse": first.exercises[0]! },
      10_000,
    );
    let second = second0;
    for (const set of second.exercises[0]!.sets) {
      second = updateSet(second, set.id, {
        weightKg: set.kind === "work" ? 62.5 : 40,
        reps: 8,
      });
      second = completeSet(second, set.id, 11_000);
    }
    second = finishSession(second, 10_000 + 3600_000);
    const sum = summarize(second, [first, second]);
    expect(sum.durationSec).toBe(3600);
    expect(sum.workSets).toBe(3);
    expect(sum.volumeKg).toBe(62.5 * 8 * 3);
    expect(sum.records).toEqual([
      {
        exerciseId: "schraegbank-multipresse",
        name: "Schrägbankdrücken (Multipresse)",
        kind: "load",
        added: false,
        value: 62.5,
        previous: 60,
      },
    ]);
  });

  it('erstes Training: keine "Rekorde" ohne Vergleich', () => {
    const first = finishSession(fillAndComplete(build(), 60, 8, 2), 3);
    expect(summarize(first, [first]).records).toEqual([]);
  });

  it("Dips-Volumen rechnet mit Gesamtgewicht", () => {
    let s = build();
    const dips = s.exercises[1]!;
    for (const set of dips.sets.filter((x) => x.kind === "work")) {
      s = updateSet(s, set.id, { weightKg: 20, reps: 8 });
      s = completeSet(s, set.id, 1);
    }
    expect(summarize(finishSession(s, 2), []).volumeKg).toBe(101 * 8 * 3);
  });
});
