import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/instance';
import { exerciseSeries, shows1RM, trendOf } from '../domain/stats';
import type { SessionExercise } from '../domain/types';
import { addDays, formatDate, todayLocal, WEEKDAY_SHORT, weekdayOf } from '../lib/date';
import { formatAdded, formatKg, formatOneDecimal } from '../lib/format';
import { ChartLegend, LineChart, type ChartSeries } from '../ui/charts';
import { Card, Eyebrow } from '../ui/components';
import { IconArrowRight, IconBack } from '../ui/icons';
import { back, go, paths } from '../ui/router';
import { lastSetLabel } from './ProgressScreen';

type Range = '3m' | '1y' | 'all';
const RANGES: Array<[Range, string]> = [
  ['3m', '3 Monate'],
  ['1y', '1 Jahr'],
  ['all', 'Alles'],
];

function setsLine(ex: SessionExercise) {
  return ex.sets
    .filter((s) => s.done && s.kind === 'work' && s.weightKg !== null && s.reps !== null)
    .map((s) => `${ex.loadType === 'added' ? formatAdded(s.weightKg!) : formatKg(s.weightKg!)}×${s.reps}`)
    .join(' · ');
}

/** Verlauf einer Übung: Diagramm + alle Trainings damit. */
export function ExerciseScreen({ id }: { id: string }) {
  const [range, setRange] = useState<Range>('3m');
  const data = useLiveQuery(async () => {
    const [exercise, sessions] = await Promise.all([db.exercises.get(id), db.sessions.where('exerciseIds').equals(id).toArray()]);
    return { exercise, sessions: sessions.filter((s) => s.status === 'done') };
  }, [id]);
  if (!data) return <div className="h-dvh" />;
  const { exercise, sessions } = data;
  const series = exerciseSeries(sessions, id);
  const anyEx = sessions.flatMap((s) => s.exercises).find((e) => e.exerciseId === id);
  const info = exercise ?? anyEx;
  const name = exercise?.name ?? anyEx?.name ?? 'Übung';
  const with1RM = info ? shows1RM(info) : true;
  const added = info?.loadType === 'added';
  const fmtLoad = (kg: number) => (added ? `${formatAdded(kg)} kg` : `${formatKg(kg)} kg`);
  const today = todayLocal();
  const from = range === '3m' ? addDays(today, -91) : range === '1y' ? addDays(today, -365) : '0000-01-01';
  const visible = series.filter((p) => p.date >= from);
  const bestLoad = series.reduce<number | null>((m, p) => (p.maxLoad !== null && (m === null || p.maxLoad > m) ? p.maxLoad : m), null);
  const best1RM = series.reduce<number | null>((m, p) => (p.best1RM !== null && (m === null || p.best1RM > m) ? p.best1RM : m), null);
  const trend = trendOf(series, with1RM);

  const chart: ChartSeries[] = [
    {
      label: added ? 'Bestes Zusatzgewicht' : 'Bestes Gewicht',
      color: 'var(--accent)',
      points: visible.filter((p) => p.maxLoad !== null).map((p) => ({ date: p.date, value: p.maxLoad! })),
    },
  ];
  if (with1RM) {
    chart.push({
      label: '1RM (geschätzt)',
      color: 'var(--run)',
      dashed: true,
      points: visible.filter((p) => p.best1RM !== null).map((p) => ({ date: p.date, value: p.best1RM! })),
    });
  }
  const sessionsDesc = [...sessions].sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));

  return (
    <div className="pt-safe px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <header className="flex items-center gap-1 pt-3 pb-2">
        <button
          type="button"
          onClick={() => back(paths.progress)}
          aria-label="Zurück"
          className="-ml-2 grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-surface-2"
        >
          <IconBack />
        </button>
        <h1 className="min-w-0 text-[22px] leading-tight font-bold">{name}</h1>
      </header>

      {series.length === 0 ? (
        <p className="text-[15px] text-muted">Mit dieser Übung gibt es noch kein abgeschlossenes Training.</p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Tile label={added ? 'Bestes Zusatz' : 'Bestes Gewicht'} value={bestLoad !== null ? fmtLoad(bestLoad) : '–'} />
            {with1RM ? (
              <Tile label="1RM geschätzt" value={best1RM !== null ? `${formatOneDecimal(best1RM)} kg` : '–'} />
            ) : (
              <Tile label="Meiste Wdh." value={String(Math.max(0, ...series.map((p) => p.topSet?.reps ?? 0)))} />
            )}
            <Tile label="Trainings" value={String(series.length)} />
          </div>

          <Card>
            <div role="tablist" aria-label="Zeitraum" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
              {RANGES.map(([r, label]) => (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={range === r}
                  onClick={() => setRange(r)}
                  className={`min-h-10 rounded-lg text-[14px] font-medium ${range === r ? 'bg-surface-3 text-fg' : 'text-muted'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-3">
              {visible.length === 0 ? (
                <p className="py-6 text-center text-[14px] text-muted">In diesem Zeitraum kein Training.</p>
              ) : (
                <LineChart series={chart} ariaLabel={`${name}: Verlauf von ${chart.map((c) => c.label).join(' und ')}`} />
              )}
            </div>
            <ChartLegend series={chart} />
            <p className="mt-2 text-[12px] text-muted">
              {with1RM
                ? 'Das 1RM ist eine Schätzung (Epley: Gewicht × (1 + Wdh./30)), kein gemessener Wert.'
                : 'Verglichen wird nur das Zusatzgewicht – dein Körpergewicht spielt keine Rolle, auch wenn es schwankt.'}
              {info?.perSide && ' Gewicht je Seite.'}
            </p>
            {trend && (
              <p className="mt-2 text-[14px]">
                {trend.delta > 0 ? 'Stärker geworden: ' : trend.delta < 0 ? 'Etwas weniger: ' : 'Gleich geblieben '}
                {trend.delta !== 0 && (
                  <span className="tnum font-semibold">
                    {trend.delta > 0 ? '+' : '−'}
                    {trend.metric === 'reps'
                      ? `${Math.abs(trend.delta)} Wdh.`
                      : `${trend.metric === 'e1rm' ? formatOneDecimal(Math.abs(trend.delta)) : formatKg(Math.abs(trend.delta))} kg`}
                  </span>
                )}{' '}
                in {trend.days} Tagen ({trend.metric === 'e1rm' ? '1RM geschätzt' : trend.metric === 'load' ? (added ? 'Zusatzgewicht' : 'Gewicht') : 'Wiederholungen'})
              </p>
            )}
          </Card>

          <Card className="!px-2">
            <div className="px-2">
              <Eyebrow>Trainings mit dieser Übung</Eyebrow>
            </div>
            <ul className="mt-1 divide-y divide-line/60">
              {sessionsDesc.map((s) => {
                const exs = s.exercises.filter((e) => e.exerciseId === id && !e.skipped);
                const point = series.find((p) => p.sessionId === s.id);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => go(paths.session(s.id))}
                      className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="tnum block text-[14px] text-muted">
                          {WEEKDAY_SHORT[weekdayOf(s.date)]} {formatDate(s.date)} · {s.name}
                        </span>
                        <span className="tnum block text-[15px]">{exs.map(setsLine).filter(Boolean).join(' · ') || '–'}</span>
                        {point && info && (
                          <span className="tnum block text-[12px] text-muted">
                            Bester Satz: {lastSetLabel({ loadType: info.loadType, perSide: info.perSide }, point.topSet)}
                          </span>
                        )}
                      </span>
                      <IconArrowRight size={18} className="shrink-0 text-muted" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface px-1 py-3">
      <div className="tnum text-[18px] leading-tight font-bold">{value}</div>
      <div className="text-[12px] text-muted">{label}</div>
    </div>
  );
}
