import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/instance';
import { addBodyweight, updateSettings } from '../db/repo';
import { bodyweightAt } from '../domain/load';
import { daysAgoText } from '../domain/report';
import { diffDays, formatDate, todayLocal } from '../lib/date';
import { formatKg, parseDecimal } from '../lib/format';
import { Button, Card, Eyebrow, Toggle } from '../ui/components';
import { devicePlatform, isStandalone, useInstallPrompt } from '../ui/install';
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

      {!isStandalone() && <InstallCard />}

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

function InstallCard() {
  const platform = devicePlatform();
  const install = useInstallPrompt();
  const toast = useToast();
  return (
    <Card className="mb-3 ring-1 ring-accent/40">
      <Eyebrow>Als App installieren</Eyebrow>
      {platform === 'ios' ? (
        <>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px]">
            <li>Diese Seite in Safari öffnen.</li>
            <li>Auf das Teilen-Symbol tippen (Quadrat mit Pfeil nach oben).</li>
            <li>„Zum Home-Bildschirm“ wählen, dann „Hinzufügen“.</li>
          </ol>
          <p className="mt-2 rounded-xl bg-warm-soft px-3 py-2 text-[14px] text-warm">
            Wichtig: Die installierte App hat auf dem iPhone einen eigenen Speicher. Was du hier im Browser einträgst, ist
            dort nicht zu sehen. Also zuerst installieren – oder vorher sichern und in der App einlesen.
          </p>
        </>
      ) : (
        <>
          <p className="mt-2 text-[15px]">
            In Chrome oben rechts auf das Menü ⋮ tippen, dann „App installieren“ oder „Zum Startbildschirm hinzufügen“.
          </p>
          {install && (
            <Button
              variant="primary"
              className="mt-3 w-full"
              onClick={() => void install().then((ok) => ok && toast('Installiert – öffne die App jetzt vom Startbildschirm'))}
            >
              Jetzt installieren
            </Button>
          )}
        </>
      )}
      <p className="mt-2 text-[13px] text-muted">Danach startet sie wie eine normale App, im Vollbild und auch ohne Internet.</p>
    </Card>
  );
}
