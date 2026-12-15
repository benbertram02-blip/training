import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/instance';
import { addBodyweight, updateSettings } from '../db/repo';
import { bodyweightAt } from '../domain/load';
import { daysAgoText } from '../domain/report';
import { diffDays, formatDate, todayLocal } from '../lib/date';
import { formatKg, parseDecimal } from '../lib/format';
import { Button, Card, Eyebrow, Toggle } from '../ui/components';
import { go, paths } from '../ui/router';
import { useToast } from '../ui/toast';

export function MoreScreen() {
  const data = useLiveQuery(async () => {
    const [settings, bodyweights] = await Promise.all([db.settings.get('app'), db.bodyweights.orderBy('date').toArray()]);
    return { settings, bodyweights };
  }, []);
  const [bw, setBw] = useState('');
  const toast = useToast();
  if (!data) return <div className="h-dvh" />;
  const { settings, bodyweights } = data;
  const today = todayLocal();
  const current = bodyweightAt(bodyweights, today);
  const lastEntry = bodyweights[bodyweights.length - 1];
  const kg = parseDecimal(bw);
  const valid = kg !== null && kg >= 30 && kg <= 300;

  return (
    <div className="pt-safe mx-auto max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <h1 className="pt-5 pb-3 text-[32px] font-bold tracking-tight">Mehr</h1>

      <Card>
        <Eyebrow>Körpergewicht</Eyebrow>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tnum text-[28px] font-bold">{current !== null ? `${formatKg(current)} kg` : '–'}</span>
          {lastEntry && <span className="text-[14px] text-muted">seit {formatDate(lastEntry.date)}</span>}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || kg === null) return;
            await addBodyweight(db, kg, today);
            setBw('');
            toast(`Körpergewicht ${formatKg(kg)} kg gespeichert`);
          }}
        >
          <input
            inputMode="decimal"
            placeholder="Neuer Wert in kg"
            aria-label="Neues Körpergewicht in kg"
            value={bw}
            onChange={(e) => /^[0-9.,]*$/.test(e.target.value) && setBw(e.target.value)}
            className="tnum h-12 min-w-0 flex-1 rounded-xl bg-surface-2 px-3 text-[17px] outline-none focus:ring-2 focus:ring-accent"
          />
          <Button type="submit" variant="primary" disabled={!valid}>
            Speichern
          </Button>
        </form>
        <p className="mt-2 text-[13px] text-muted">Gilt ab heute. Frühere Trainings behalten ihr damaliges Gewicht.</p>
      </Card>

      <Card className="mt-3">
        <Eyebrow>Trainingsplan</Eyebrow>
        <Button className="mt-2 w-full" onClick={() => go(paths.plan)}>
          Plan bearbeiten
        </Button>
      </Card>

      <Card className="mt-3">
        <Eyebrow>Einstellungen</Eyebrow>
        <Toggle
          label="Helles Design"
          description="Standard ist dunkel"
          checked={settings?.theme === 'light'}
          onChange={(v) => void updateSettings(db, { theme: v ? 'light' : 'dark' })}
        />
        <Toggle
          label="Steigerungsvorschlag"
          description="Zeigt im Training, was du heute versuchen kannst"
          checked={settings?.progression !== false}
          onChange={(v) => void updateSettings(db, { progression: v })}
        />
      </Card>

      <Card className="mt-3">
        <Eyebrow>Datensicherung</Eyebrow>
        <p className="mt-1 text-[15px]">
          Letzte Sicherung:{' '}
          {settings?.lastBackupAt ? (
            <strong>
              {daysAgoText(diffDays(todayLocal(settings.lastBackupAt), today))} ({formatDate(todayLocal(settings.lastBackupAt))})
            </strong>
          ) : (
            <strong>noch keine</strong>
          )}
        </p>
        <Button className="mt-2 w-full" onClick={() => go(paths.backup)}>
          Sichern, einlesen, für Claude kopieren
        </Button>
      </Card>
    </div>
  );
}
