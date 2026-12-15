import { useState } from 'react';
import { db } from '../db/instance';
import { setRunDone, updateRunDetails } from '../db/repo';
import { runHint } from '../domain/runPlan';
import type { WeekItem } from '../domain/week';
import { formatDuration, WEEKDAY_SHORT, weekdayOf, type LocalDate } from '../lib/date';
import { formatOneDecimal, parseDecimal, parseDurationInput } from '../lib/format';
import { Card, Eyebrow } from '../ui/components';
import { useTapGuard } from '../ui/hooks';
import { IconCheck, IconRun } from '../ui/icons';
import { itemStatusText } from './WeekStrip';

/** Lauf: nur anzeigen und abhaken. Aufgezeichnet wird mit Strava. */
export function RunCard({ item, today }: { item: WeekItem; today: LocalDate }) {
  const run = item.run;
  const guard = useTapGuard();
  const done = item.status === 'done';
  const [kmDraft, setKmDraft] = useState<string | null>(null);
  const [timeDraft, setTimeDraft] = useState<string | null>(null);
  if (!run) return null;
  const log = item.runLog;

  const toggle = () => {
    if (guard(item.key)) return;
    void setRunDone(db, run.id, !done, today, Date.now());
  };

  const kmValue = kmDraft ?? (log?.km != null ? formatOneDecimal(log.km) : '');
  const timeValue = timeDraft ?? (log?.durationSec != null ? formatDuration(log.durationSec) : '');

  return (
    <Card className="border-l-4 border-run">
      <div className="flex items-center justify-between gap-2">
        <Eyebrow className="flex items-center gap-1.5 !text-run">
          <IconRun size={16} /> Lauf · {WEEKDAY_SHORT[weekdayOf(item.date)]}
          {run.optional && ' · optional'}
        </Eyebrow>
        <span className="text-[13px] text-muted">{itemStatusText(item)}</span>
      </div>
      <h2 className="mt-1 text-[21px] leading-tight font-bold">{item.title.replace(/^Lauf /, '')}</h2>
      <p className="mt-1 text-[15px] text-muted">{runHint(run)}</p>
      {run.lightWeek && <p className="mt-1 text-[13px] text-muted">Leichte Woche – bewusst ruhig bleiben.</p>}

      <button
        type="button"
        onClick={toggle}
        aria-pressed={done}
        className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-[16px] font-semibold ${
          done ? 'bg-run text-bg' : 'bg-run-soft text-run active:brightness-110'
        }`}
      >
        <IconCheck size={20} />
        {done ? 'Erledigt' : 'Als erledigt abhaken'}
      </button>

      {done && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[13px] text-muted">km (optional)</span>
            <input
              inputMode="decimal"
              enterKeyHint="done"
              placeholder={formatOneDecimal(run.km)}
              value={kmValue}
              onFocus={() => setKmDraft(kmValue)}
              onBlur={() => setKmDraft(null)}
              onChange={(e) => {
                setKmDraft(e.target.value);
                const v = e.target.value.trim() === '' ? null : parseDecimal(e.target.value);
                if (v !== null || e.target.value.trim() === '')
                  void updateRunDetails(db, run.id, { km: v }, today, Date.now());
              }}
              className="tnum mt-1 h-12 w-full rounded-xl bg-surface-2 px-3 text-[17px] outline-none focus:ring-2 focus:ring-run"
            />
          </label>
          <label className="block">
            <span className="text-[13px] text-muted">Zeit (optional)</span>
            <input
              inputMode="numeric"
              enterKeyHint="done"
              placeholder="mm:ss"
              value={timeValue}
              onFocus={() => setTimeDraft(timeValue)}
              onBlur={() => setTimeDraft(null)}
              onChange={(e) => {
                setTimeDraft(e.target.value);
                const v = parseDurationInput(e.target.value);
                if (v !== null || e.target.value.trim() === '')
                  void updateRunDetails(db, run.id, { durationSec: v }, today, Date.now());
              }}
              className="tnum mt-1 h-12 w-full rounded-xl bg-surface-2 px-3 text-[17px] outline-none focus:ring-2 focus:ring-run"
            />
          </label>
        </div>
      )}
    </Card>
  );
}
