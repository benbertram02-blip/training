import { totalLoadLabel } from '../../domain/load';
import type { Suggestion } from '../../domain/progression';
import type { SessionExercise, SetEntry } from '../../domain/types';
import { formatDuration } from '../../lib/date';
import { formatAdded, formatKg } from '../../lib/format';
import { IconCheck, IconDots, IconMinus, IconNote, IconPlus } from '../../ui/icons';
import { NumInput } from './NumInput';

export interface SetHandlers {
  onValue: (setId: string, patch: Partial<Pick<SetEntry, 'weightKg' | 'reps'>>) => void;
  onStep: (setId: string, field: 'weightKg' | 'reps', delta: number) => void;
  onCheck: (set: SetEntry) => void;
  onActivate: (setId: string) => void;
  onSetMenu: (setId: string) => void;
}

function repsLabel(min: number, max: number) {
  return min === max ? `${max}` : `${min}–${max}`;
}

function weightText(ex: SessionExercise, kg: number) {
  return ex.loadType === 'added' ? formatAdded(kg) : formatKg(kg);
}

function lastText(ex: SessionExercise, s: SetEntry | undefined) {
  if (!s || s.weightKg === null || s.reps === null) return '–';
  return `${weightText(ex, s.weightKg)} × ${s.reps}`;
}

export function ExerciseCard({
  ex,
  last,
  note,
  swappedFromName,
  suggestion,
  bodyweightKg,
  activeSetId,
  handlers,
  onMenu,
  onApplySuggestion,
  onAddSet,
}: {
  ex: SessionExercise;
  last: SessionExercise | null;
  note: string;
  swappedFromName: string | null;
  suggestion: Suggestion | null;
  bodyweightKg: number | null;
  activeSetId: string | null;
  handlers: SetHandlers;
  onMenu: () => void;
  onApplySuggestion: (weightKg: number) => void;
  onAddSet: () => void;
}) {
  const lastWarm = last?.sets.filter((s) => s.kind === 'warmup' && s.done) ?? [];
  const lastWork = last?.sets.filter((s) => s.kind === 'work' && s.done) ?? [];
  const unit = ex.loadType === 'added' ? '+kg' : 'kg';
  const doneWork = ex.sets.filter((s) => s.kind === 'work' && s.done).length;
  const totalWork = ex.sets.filter((s) => s.kind === 'work').length;
  // Beschriftung je Zeile: "A" = Aufwärmsatz, sonst laufende Nummer; dazu der passende Satz vom letzten Mal.
  const rows: Array<{ set: SetEntry; label: string; prev: SetEntry | undefined }> = [];
  let warmIdx = 0;
  let workIdx = 0;
  for (const s of ex.sets) {
    if (s.kind === 'warmup') {
      rows.push({ set: s, label: 'A', prev: lastWarm[warmIdx] });
      warmIdx += 1;
    } else {
      workIdx += 1;
      rows.push({ set: s, label: String(workIdx), prev: lastWork[workIdx - 1] });
    }
  }

  if (ex.skipped) {
    return (
      <section className="rounded-2xl bg-surface p-3 opacity-70" aria-label={`${ex.name}, ausgelassen`}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[17px] font-semibold line-through decoration-muted">{ex.name}</h3>
            <div className="text-[13px] text-muted">Heute ausgelassen</div>
          </div>
          <button
            type="button"
            onClick={onMenu}
            aria-label={`Menü für ${ex.name}`}
            className="grid h-12 w-12 place-items-center rounded-full text-muted active:bg-surface-2"
          >
            <IconDots />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-surface p-3" aria-label={ex.name}>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 pt-1">
          <h3 className="text-[18px] leading-snug font-semibold">{ex.name}</h3>
          <div className="tnum text-[13px] text-muted">
            {ex.target.sets} × {repsLabel(ex.target.repMin, ex.target.repMax)} · Pause {formatDuration(ex.target.restSec)}
            {ex.perSide && ' · je Seite'}
            {totalWork > 0 && ` · ${doneWork}/${totalWork}`}
          </div>
        </div>
        <button
          type="button"
          onClick={onMenu}
          aria-label={`Menü für ${ex.name}`}
          className="-mr-1 grid h-12 w-12 shrink-0 place-items-center rounded-full text-muted active:bg-surface-2"
        >
          <IconDots />
        </button>
      </div>

      {swappedFromName && <p className="mt-1 text-[13px] text-muted">Heute statt {swappedFromName}</p>}
      {note && (
        <p className="mt-1.5 flex gap-1.5 text-[14px] text-muted">
          <IconNote size={16} className="mt-0.5 shrink-0" />
          <span className="whitespace-pre-line">{note}</span>
        </p>
      )}

      {suggestion && (
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-accent-soft py-1.5 pr-1.5 pl-3 text-[14px] text-accent-text">
          <span className="min-w-0 flex-1">
            {suggestion.kind === 'increase' ? (
              <>
                <b>Steigern:</b> {weightText(ex, suggestion.weightKg)} kg × {suggestion.reps}+
              </>
            ) : (
              <>
                <b>Ziel:</b> {weightText(ex, suggestion.weightKg)} kg × {suggestion.reps.join('/')}
              </>
            )}
          </span>
          {suggestion.kind === 'increase' &&
            ex.sets.some((s) => s.kind === 'work' && !s.done && s.weightKg !== suggestion.weightKg) && (
              <button
                type="button"
                onClick={() => onApplySuggestion(suggestion.weightKg)}
                className="min-h-10 shrink-0 rounded-lg bg-accent px-3 text-[14px] font-semibold text-accent-ink"
              >
                Übernehmen
              </button>
            )}
        </div>
      )}

      <div
        className="mt-2 grid grid-cols-[38px_minmax(0,1fr)_76px_58px_52px] items-end gap-1.5 px-0.5 pb-1 text-[12px] font-medium text-muted"
        aria-hidden="true"
      >
        <span className="text-center">Satz</span>
        <span>Letztes Mal</span>
        <span className="text-center">{unit}</span>
        <span className="text-center">Wdh.</span>
        <span className="text-center">
          <IconCheck size={14} className="inline" />
        </span>
      </div>

      <ol className="space-y-1">
        {rows.map(({ set, label, prev }) => (
          <SetRow
            key={set.id}
            ex={ex}
            set={set}
            label={label}
            lastLabel={lastText(ex, prev)}
            active={set.id === activeSetId}
            bodyweightKg={bodyweightKg}
            handlers={handlers}
          />
        ))}
      </ol>

      <button
        type="button"
        onClick={onAddSet}
        className="mt-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl text-[15px] font-medium text-muted active:bg-surface-2"
      >
        <IconPlus size={18} /> Satz hinzufügen
      </button>
    </section>
  );
}

function SetRow({
  ex,
  set,
  label,
  lastLabel,
  active,
  bodyweightKg,
  handlers,
}: {
  ex: SessionExercise;
  set: SetEntry;
  label: string;
  lastLabel: string;
  active: boolean;
  bodyweightKg: number | null;
  handlers: SetHandlers;
}) {
  const isWarm = set.kind === 'warmup';
  const step = ex.target.stepKg > 0 ? ex.target.stepKg : 2.5;
  const kindName = `${ex.name}, ${isWarm ? 'Aufwärmsatz' : `Satz ${label}`}`;

  return (
    <li id={`set-${set.id}`} className={`scroll-mt-20 scroll-mb-36 rounded-xl ${active && !set.done ? 'bg-surface-2/60 ring-1 ring-line' : ''}`}>
      <div className="grid grid-cols-[38px_minmax(0,1fr)_76px_58px_52px] items-center gap-1.5 p-0.5">
        <button
          type="button"
          onClick={() => handlers.onSetMenu(set.id)}
          aria-label={`${kindName}: Optionen`}
          className={`grid h-12 place-items-center rounded-xl text-[16px] font-bold ${
            isWarm ? 'bg-warm-soft text-warm' : 'text-fg active:bg-surface-2'
          }`}
        >
          {label}
        </button>
        <span className="tnum truncate text-[14px] text-muted">{lastLabel}</span>
        <NumInput
          id={`w-${set.id}`}
          value={set.weightKg}
          decimal
          label={`${kindName} ${ex.loadType === 'added' ? 'Zusatzgewicht' : 'Gewicht'} in kg`}
          prefix={ex.loadType === 'added' ? '+' : undefined}
          onValue={(v) => handlers.onValue(set.id, { weightKg: v })}
          onFocus={() => handlers.onActivate(set.id)}
          done={set.done}
          placeholder="kg"
        />
        <NumInput
          id={`r-${set.id}`}
          value={set.reps}
          decimal={false}
          label={`${kindName} Wiederholungen`}
          onValue={(v) => handlers.onValue(set.id, { reps: v })}
          onFocus={() => handlers.onActivate(set.id)}
          done={set.done}
          placeholder={repsLabel(ex.target.repMin, ex.target.repMax)}
        />
        <button
          type="button"
          onClick={() => handlers.onCheck(set)}
          aria-pressed={set.done}
          aria-label={set.done ? `${kindName} erledigt – Häkchen entfernen` : `${kindName} abhaken`}
          className={`grid h-12 w-[52px] place-items-center rounded-xl transition-colors ${
            set.done ? 'animate-pop bg-accent text-accent-ink' : 'bg-surface-3 text-muted active:bg-line'
          }`}
        >
          <IconCheck size={24} />
        </button>
      </div>

      {active && !set.done && (
        <div className="px-0.5 pt-1 pb-2">
          <div className="grid grid-cols-2 gap-2">
            <Stepper
              label={ex.loadType === 'added' ? '+kg' : 'kg'}
              valueText={set.weightKg === null ? '–' : weightText(ex, set.weightKg)}
              onMinus={() => handlers.onStep(set.id, 'weightKg', -step)}
              onPlus={() => handlers.onStep(set.id, 'weightKg', step)}
              minusLabel={`${formatKg(step)} kg weniger`}
              plusLabel={`${formatKg(step)} kg mehr`}
            />
            <Stepper
              label="Wdh."
              valueText={set.reps === null ? '–' : String(set.reps)}
              onMinus={() => handlers.onStep(set.id, 'reps', -1)}
              onPlus={() => handlers.onStep(set.id, 'reps', 1)}
              minusLabel="Eine Wiederholung weniger"
              plusLabel="Eine Wiederholung mehr"
            />
          </div>
          {ex.countsBodyweight && set.weightKg !== null && (
            <p className="tnum mt-1.5 text-center text-[14px] text-muted">
              Gesamt: {totalLoadLabel(set.weightKg, bodyweightKg)}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function Stepper({
  label,
  valueText,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
}: {
  label: string;
  valueText: string;
  onMinus: () => void;
  onPlus: () => void;
  minusLabel: string;
  plusLabel: string;
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-surface-2 p-1">
      <button
        type="button"
        onClick={onMinus}
        aria-label={minusLabel}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-surface-3 active:bg-line"
      >
        <IconMinus size={22} />
      </button>
      <div className="min-w-0 flex-1 text-center">
        <div className="text-[11px] leading-none text-muted">{label}</div>
        <div className="tnum truncate text-[17px] leading-tight font-semibold">{valueText}</div>
      </div>
      <button
        type="button"
        onClick={onPlus}
        aria-label={plusLabel}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-surface-3 active:bg-line"
      >
        <IconPlus size={22} />
      </button>
    </div>
  );
}
