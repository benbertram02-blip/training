import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { db } from '../db/instance';
import { addTemplate, changeTemplate, deleteExerciseIfUnused, saveExercise } from '../db/repo';
import {
  addPlanned,
  exerciseUsedInPlan,
  movePlanned,
  newExercise,
  newPlannedExercise,
  newTemplate,
  removePlanned,
  updatePlanned,
} from '../domain/plan';
import { defaultMakeId } from '../domain/session';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup, type PlannedExercise, type Template } from '../domain/types';
import { applyPermanent, weekdayForWeek } from '../domain/week';
import { formatDuration, todayLocal, WEEKDAY_LONG, WEEKDAY_SHORT, weekStartOf, type Weekday } from '../lib/date';
import { formatKg } from '../lib/format';
import { Button, Card, Eyebrow, MenuItem, Sheet, Stepper, TextField, Toggle } from '../ui/components';
import { useBusy } from '../ui/hooks';
import { IconArrowRight, IconBack, IconCheck, IconDown, IconPlus, IconTrash, IconUp } from '../ui/icons';
import { back, go, paths } from '../ui/router';
import { useToast } from '../ui/toast';

function Page({ title, backTo, children }: { title: string; backTo: string; children: ReactNode }) {
  return (
    <div className="pt-safe px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <header className="flex items-center gap-1 pt-3 pb-2">
        <button
          type="button"
          onClick={() => back(backTo)}
          aria-label="Zurück"
          className="-ml-2 grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-surface-2"
        >
          <IconBack />
        </button>
        <h1 className="min-w-0 truncate text-[22px] leading-tight font-bold">{title}</h1>
      </header>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

const thisWeek = () => weekStartOf(todayLocal());

function repLabel(p: PlannedExercise) {
  return p.repMin === p.repMax ? `${p.repMax}` : `${p.repMin}–${p.repMax}`;
}

function plannedLine(p: PlannedExercise) {
  const warm = p.warmupSets > 0 ? ` · ${p.warmupSets} Aufwärm${p.warmupSets === 1 ? 'satz' : 'sätze'}` : '';
  return `${p.sets} × ${repLabel(p)}${warm} · ${formatDuration(p.restSec)} Pause`;
}

function loadLabel(e: Exercise) {
  const art = e.loadType === 'added' ? (e.countsBodyweight ? 'Körpergewicht + Zusatz' : 'Zusatzgewicht') : 'Gewicht';
  return `${art}${e.perSide ? ' je Seite' : ''}${e.muscles.length ? ` · ${e.muscles.join(', ')}` : ''}`;
}

// ---------- Übersicht ----------

export function PlanScreen() {
  const data = useLiveQuery(async () => {
    const [templates, exercises] = await Promise.all([db.templates.toArray(), db.exercises.toArray()]);
    templates.sort((a, b) => a.order - b.order);
    exercises.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return { templates, exercises };
  }, []);
  const [busy, run] = useBusy();
  if (!data) return <div className="h-dvh" />;
  const { templates, exercises } = data;
  const week = thisWeek();

  return (
    <Page title="Plan bearbeiten" backTo={paths.more}>
      <p className="text-[14px] text-muted">
        Änderungen gelten für neue Trainings. Abgeschlossene Trainings bleiben, wie sie waren – auch ein laufendes Training
        ändert sich nicht.
      </p>
      <Card className="!px-2">
        <div className="px-2">
          <Eyebrow>Einheiten</Eyebrow>
        </div>
        <ul className="mt-1">
          {templates.map((t) => {
            const wd = weekdayForWeek(t, week);
            return (
              <li key={t.id}>
                <Row
                  title={t.name}
                  sub={`${t.kind === 'bonus' ? 'Bonus, an jedem Tag' : wd ? WEEKDAY_LONG[wd] : 'kein fester Tag'} · ${t.exercises.length} Übungen`}
                  onClick={() => go(paths.template(t.id))}
                />
              </li>
            );
          })}
        </ul>
        <Button
          className="mt-2 w-full"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const t = newTemplate(defaultMakeId(), Math.max(0, ...templates.map((x) => x.order)) + 1, week);
              await addTemplate(db, t);
              go(paths.template(t.id));
            })
          }
        >
          <IconPlus size={18} /> Neue Einheit
        </Button>
      </Card>

      <Card className="!px-2">
        <div className="px-2">
          <Eyebrow>Übungen</Eyebrow>
        </div>
        <ul className="mt-1">
          {exercises.map((e) => (
            <li key={e.id}>
              <Row title={e.name} sub={loadLabel(e)} onClick={() => go(paths.catalog(e.id))} />
            </li>
          ))}
        </ul>
        <NewExerciseButton
          onCreated={(e) => go(paths.catalog(e.id))}
          label="Neue Übung"
        />
      </Card>
    </Page>
  );
}

function Row({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-surface-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium">{title}</span>
        <span className="block text-[13px] text-muted">{sub}</span>
      </span>
      <IconArrowRight size={18} className="shrink-0 text-muted" />
    </button>
  );
}

function NewExerciseButton({ onCreated, label }: { onCreated: (e: Exercise) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, run] = useBusy();
  const valid = name.trim().length > 0;
  return (
    <>
      <Button className="mt-2 w-full" onClick={() => setOpen(true)}>
        <IconPlus size={18} /> {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Neue Übung">
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!valid) return;
            void run(async () => {
              const e = newExercise(defaultMakeId(), name.trim());
              await saveExercise(db, e);
              setOpen(false);
              setName('');
              onCreated(e);
            });
          }}
        >
          <label className="block">
            <span className="text-[13px] text-muted">Name</span>
            <input
              autoFocus
              value={name}
              maxLength={200}
              onChange={(ev) => setName(ev.target.value)}
              className="mt-1 h-12 w-full rounded-xl bg-surface-2 px-3 text-[17px] outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
          <Button type="submit" variant="primary" size="lg" className="mt-3 w-full" disabled={!valid || busy}>
            Anlegen
          </Button>
        </form>
      </Sheet>
    </>
  );
}

// ---------- Einheit ----------

export function TemplateScreen({ id }: { id: string }) {
  const data = useLiveQuery(async () => {
    const [template, exercises] = await Promise.all([db.templates.get(id), db.exercises.toArray()]);
    exercises.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return { template: template ?? null, exercises };
  }, [id]);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  if (!data) return <div className="h-dvh" />;
  const { template: t, exercises } = data;
  if (!t) {
    return (
      <Page title="Einheit" backTo={paths.plan}>
        <p className="text-muted">Diese Einheit gibt es nicht mehr.</p>
      </Page>
    );
  }
  const exById = new Map(exercises.map((e) => [e.id, e]));
  const week = thisWeek();
  const wd = weekdayForWeek(t, week);
  const change = (fn: (x: Template) => Template) => void changeTemplate(db, t.id, fn);
  const editingPlanned = t.exercises.find((p) => p.id === editing);

  return (
    <Page title={t.name} backTo={paths.plan}>
      <Card>
        <div className="space-y-3">
          <TextField label="Name" value={t.name} onValue={(v) => change((x) => ({ ...x, name: v.trim() ? v : x.name }))} />
          <TextField
            label="Kurzname (für Wochenleiste und Hinweise)"
            value={t.shortName}
            maxLength={30}
            onValue={(v) => change((x) => ({ ...x, shortName: v }))}
          />
        </div>
      </Card>

      {t.kind === 'regular' ? (
        <Card>
          <Eyebrow>Wochentag</Eyebrow>
          <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Wochentag">
            {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((d) => (
              <DayChip
                key={d}
                label={WEEKDAY_SHORT[d]}
                selected={wd === d}
                onClick={() => {
                  change((x) => applyPermanent(x, week, d));
                  toast(`${t.shortName || t.name} ab dieser Woche am ${WEEKDAY_LONG[d]}`);
                }}
              />
            ))}
            <DayChip
              label="Kein"
              selected={wd === null}
              onClick={() => {
                change((x) => applyPermanent(x, week, null));
                toast(`${t.shortName || t.name} hat ab dieser Woche keinen festen Tag`);
              }}
            />
          </div>
          <p className="mt-2 text-[13px] text-muted">
            Gilt ab dieser Woche, frühere Wochen bleiben. Nur für eine Woche verschieben: im Tab „Woche“.
          </p>
          <div className="mt-2 border-t border-line pt-1">
            <Toggle
              label="Beintraining"
              description="Hinweis, wenn es direkt vor einem wichtigen Lauf liegt"
              checked={t.legs}
              onChange={(v) => change((x) => ({ ...x, legs: v }))}
            />
            <Toggle
              label="Hinweis bei Bonus daneben"
              description="Für Brust und Rücken: Dips und Klimmzüge belasten dieselben Muskeln"
              checked={t.nearBonusHint}
              onChange={(v) => change((x) => ({ ...x, nearBonusHint: v }))}
            />
          </div>
        </Card>
      ) : (
        <p className="px-1 text-[14px] text-muted">Bonus-Einheit: hat keinen festen Tag und lässt sich an jedem Tag starten.</p>
      )}

      <Card className="!px-2">
        <div className="px-2">
          <Eyebrow>Übungen</Eyebrow>
        </div>
        {t.exercises.length === 0 && <p className="px-2 pt-1 text-[15px] text-muted">Noch keine Übung.</p>}
        <ol className="mt-1">
          {t.exercises.map((p, i) => (
            <li key={p.id}>
              <Row title={`${i + 1}. ${exById.get(p.exerciseId)?.name ?? p.exerciseId}`} sub={plannedLine(p)} onClick={() => setEditing(p.id)} />
            </li>
          ))}
        </ol>
        <Button className="mt-2 w-full" onClick={() => setAdding(true)}>
          <IconPlus size={18} /> Übung hinzufügen
        </Button>
      </Card>

      <Sheet open={!!editingPlanned} onClose={() => setEditing(null)} title={editingPlanned ? exById.get(editingPlanned.exerciseId)?.name : undefined}>
        {editingPlanned && (
          <PlannedEditor
            p={editingPlanned}
            exercises={exercises}
            isFirst={t.exercises[0]?.id === editingPlanned.id}
            isLast={t.exercises[t.exercises.length - 1]?.id === editingPlanned.id}
            onPatch={(patch) => change((x) => updatePlanned(x, editingPlanned.id, patch))}
            onMove={(dir) => change((x) => movePlanned(x, editingPlanned.id, dir))}
            onRemove={() => {
              const before = t;
              setEditing(null);
              change((x) => removePlanned(x, editingPlanned.id));
              toast('Übung aus der Einheit entfernt', {
                label: 'Rückgängig',
                run: () => void changeTemplate(db, before.id, () => before),
              });
            }}
          />
        )}
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Übung hinzufügen">
        {exercises.map((e) => (
          <MenuItem
            key={e.id}
            onClick={() => {
              setAdding(false);
              change((x) => addPlanned(x, newPlannedExercise(defaultMakeId(), e.id)));
              toast(`${e.name} hinzugefügt (3 × 6–8)`);
            }}
          >
            {e.name}
            <span className="block text-[13px] text-muted">{loadLabel(e)}</span>
          </MenuItem>
        ))}
        <div className="px-1 pt-2">
          <NewExerciseButton
            label="Neue Übung anlegen"
            onCreated={(e) => {
              setAdding(false);
              change((x) => addPlanned(x, newPlannedExercise(defaultMakeId(), e.id)));
              toast(`${e.name} angelegt und hinzugefügt`);
            }}
          />
        </div>
      </Sheet>
    </Page>
  );
}

function DayChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`min-h-12 rounded-xl text-[15px] font-semibold ${selected ? 'bg-accent text-accent-ink' : 'bg-surface-2 active:bg-surface-3'}`}
    >
      {label}
    </button>
  );
}

const STEP_CHOICES = [1, 1.25, 2.5, 5];

function PlannedEditor({
  p,
  exercises,
  isFirst,
  isLast,
  onPatch,
  onMove,
  onRemove,
}: {
  p: PlannedExercise;
  exercises: Exercise[];
  isFirst: boolean;
  isLast: boolean;
  onPatch: (patch: Partial<PlannedExercise>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [showAlt, setShowAlt] = useState(false);
  const altNames = p.alternatives.map((a) => exercises.find((e) => e.id === a)?.name ?? a);
  return (
    <div>
      <div className="divide-y divide-line/60">
        <Stepper label="Arbeitssätze" value={p.sets} min={1} max={20} onChange={(v) => onPatch({ sets: v })} />
        <Stepper label="Aufwärmsätze" value={p.warmupSets} min={0} max={10} onChange={(v) => onPatch({ warmupSets: v })} />
        <Stepper label="Wdh. mindestens" value={p.repMin} min={1} max={100} onChange={(v) => onPatch({ repMin: v })} />
        <Stepper label="Wdh. höchstens" value={p.repMax} min={1} max={100} onChange={(v) => onPatch({ repMax: v })} />
        <Stepper
          label="Pause"
          value={p.restSec}
          step={15}
          min={0}
          max={600}
          format={(v) => formatDuration(v)}
          onChange={(v) => onPatch({ restSec: v })}
        />
        <div className="py-2">
          <div className="text-[16px]">Steigerung um</div>
          <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Steigerung">
            {STEP_CHOICES.map((s) => (
              <DayChip key={s} label={`${formatKg(s)} kg`} selected={p.stepKg === s} onClick={() => onPatch({ stepKg: s })} />
            ))}
          </div>
          <p className="mt-1 text-[13px] text-muted">Auch der Schritt für die +/−-Knöpfe im Training.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAlt(!showAlt)}
          aria-expanded={showAlt}
          className="flex min-h-14 w-full items-center gap-2 text-left"
        >
          <span className="flex-1">
            <span className="block text-[16px]">Alternativen</span>
            <span className="block text-[13px] text-muted">{altNames.length ? altNames.join(', ') : 'keine'}</span>
          </span>
          {showAlt ? <IconUp size={20} /> : <IconDown size={20} />}
        </button>
        {showAlt && (
          <ul className="pb-2">
            {exercises
              .filter((e) => e.id !== p.exerciseId)
              .map((e) => {
                const on = p.alternatives.includes(e.id);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => onPatch({ alternatives: on ? p.alternatives.filter((a) => a !== e.id) : [...p.alternatives, e.id] })}
                      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-surface-2"
                    >
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${on ? 'bg-accent text-accent-ink' : 'border-2 border-line'}`}
                      >
                        {on && <IconCheck size={16} />}
                      </span>
                      <span className="text-[15px]">{e.name}</span>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button disabled={isFirst} onClick={() => onMove(-1)}>
          <IconUp size={18} /> Nach oben
        </Button>
        <Button disabled={isLast} onClick={() => onMove(1)}>
          <IconDown size={18} /> Nach unten
        </Button>
      </div>
      <Button variant="danger" className="mt-2 w-full" onClick={onRemove}>
        <IconTrash size={18} /> Aus der Einheit entfernen
      </Button>
    </div>
  );
}

// ---------- Übung im Katalog ----------

export function CatalogScreen({ id }: { id: string }) {
  const data = useLiveQuery(async () => {
    const [exercise, templates, trained] = await Promise.all([
      db.exercises.get(id),
      db.templates.toArray(),
      db.sessions.where('exerciseIds').equals(id).count(),
    ]);
    return { exercise: exercise ?? null, templates, trained };
  }, [id]);
  const [busy, run] = useBusy();
  const toast = useToast();
  if (!data) return <div className="h-dvh" />;
  const { exercise: e, templates, trained } = data;
  if (!e) {
    return (
      <Page title="Übung" backTo={paths.plan}>
        <p className="text-muted">Diese Übung gibt es nicht mehr.</p>
      </Page>
    );
  }
  const save = (patch: Partial<Exercise>) => void saveExercise(db, { ...e, ...patch });
  const deletable = !exerciseUsedInPlan(e.id, templates) && trained === 0;
  const toggleMuscle = (m: MuscleGroup) =>
    save({ muscles: e.muscles.includes(m) ? e.muscles.filter((x) => x !== m) : [...e.muscles, m] });

  return (
    <Page title={e.name} backTo={paths.plan}>
      <p className="text-[14px] text-muted">
        Gilt für neue Trainings. Der Verlauf bleibt verbunden, auch wenn du den Namen änderst.
        {trained > 0 && ` Schon ${trained} Trainings mit dieser Übung – sie behalten ihre damaligen Einstellungen.`}
      </p>
      <Card>
        <TextField label="Name" value={e.name} onValue={(v) => v.trim() && save({ name: v })} />
      </Card>

      <Card>
        <Eyebrow>Gewicht</Eyebrow>
        <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Art des Gewichts">
          <DayChip label="Gewicht" selected={e.loadType === 'weight'} onClick={() => save({ loadType: 'weight', countsBodyweight: false })} />
          <DayChip label="Zusatzgewicht" selected={e.loadType === 'added'} onClick={() => save({ loadType: 'added' })} />
        </div>
        <p className="mt-2 text-[13px] text-muted">
          {e.loadType === 'added'
            ? 'Du trägst nur das Zusatzgewicht ein, 0 = ohne Zusatz.'
            : 'Du trägst das Gewicht an der Maschine, Stange oder am Kabel ein.'}
        </p>
        <div className="mt-1 border-t border-line pt-1">
          {e.loadType === 'added' && (
            <Toggle
              label="Körpergewicht zählt mit"
              description="Wie bei Dips und Klimmzügen: Gesamt = Körpergewicht + Zusatz (für 1RM und Volumen)"
              checked={e.countsBodyweight}
              onChange={(v) => save({ countsBodyweight: v })}
            />
          )}
          <Toggle label="Gewicht je Seite" description="Einarmig oder einbeinig" checked={e.perSide} onChange={(v) => save({ perSide: v })} />
        </div>
      </Card>

      <Card>
        <Eyebrow>Muskelgruppen</Eyebrow>
        <p className="mt-1 text-[13px] text-muted">Die zuerst gewählte zählt voll, weitere halb (für „Sätze pro Muskel“).</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {MUSCLE_GROUPS.map((m) => {
            const idx = e.muscles.indexOf(m);
            return (
              <button
                key={m}
                type="button"
                role="checkbox"
                aria-checked={idx >= 0}
                onClick={() => toggleMuscle(m)}
                className={`min-h-11 rounded-full px-3 text-[14px] font-medium ${
                  idx >= 0 ? 'bg-accent text-accent-ink' : 'bg-surface-2 active:bg-surface-3'
                }`}
              >
                {m}
                {idx === 0 && ' · Haupt'}
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <TextField
          label="Notiz (z. B. Sitzposition) – erscheint im Training"
          value={e.note}
          multiline
          maxLength={2000}
          onValue={(v) => save({ note: v })}
        />
      </Card>

      {deletable && (
        <Button
          variant="danger"
          className="w-full"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const ok = await deleteExerciseIfUnused(db, e.id);
              if (ok) {
                toast(`${e.name} gelöscht`);
                back(paths.plan);
              }
            })
          }
        >
          <IconTrash size={18} /> Übung löschen
        </Button>
      )}
    </Page>
  );
}
