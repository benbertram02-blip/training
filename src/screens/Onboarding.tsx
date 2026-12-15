import { useState } from 'react';
import { db } from '../db/instance';
import { addBodyweight, updateSettings } from '../db/repo';
import { todayLocal } from '../lib/date';
import { parseDecimal } from '../lib/format';
import { Button } from '../ui/components';
import { useBusy } from '../ui/hooks';
import { IconDumbbell } from '../ui/icons';

/** Erster Start: nur das Körpergewicht wird gebraucht (für Dips und Klimmzüge). */
export function Onboarding() {
  const [text, setText] = useState('');
  const [busy, run] = useBusy();
  const kg = parseDecimal(text);
  const valid = kg !== null && kg >= 30 && kg <= 300;

  const submit = () =>
    run(async () => {
      if (!valid || kg === null) return;
      await addBodyweight(db, kg, todayLocal());
      await updateSettings(db, { onboardingDone: true });
      // Browser bitten, die Daten nicht automatisch zu löschen.
      try {
        await navigator.storage?.persist?.();
      } catch {
        // nicht schlimm
      }
    });

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-5">
      <div className="flex-1 pt-14">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent text-accent-ink">
          <IconDumbbell size={30} />
        </div>
        <h1 className="mt-5 text-[30px] leading-tight font-bold tracking-tight">Willkommen</h1>
        <p className="mt-2 text-[16px] text-muted">
          Dein Trainingsplan ist schon eingetragen. Eine Sache fehlt noch: Bei Dips und Klimmzügen rechnet die App mit
          deinem Körpergewicht.
        </p>
        <form
          className="mt-8"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="bw" className="text-[15px] font-medium">
            Dein Körpergewicht heute
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="bw"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="z. B. 81"
              value={text}
              onChange={(e) => {
                if (/^[0-9.,]*$/.test(e.target.value)) setText(e.target.value);
              }}
              className="tnum h-14 w-full rounded-2xl bg-surface px-4 text-[24px] font-semibold outline-none focus:ring-2 focus:ring-accent"
            />
            <span className="text-[18px] text-muted">kg</span>
          </div>
          <p className="mt-2 text-[13px] text-muted">Du kannst es jederzeit unter „Mehr“ ändern. Alte Trainings behalten ihren Wert.</p>
          <Button type="submit" variant="primary" size="lg" className="mt-8 w-full" disabled={!valid || busy}>
            Los geht’s
          </Button>
        </form>
      </div>
      <p className="pb-4 text-center text-[12px] text-muted">Alle Daten bleiben auf diesem Handy.</p>
    </div>
  );
}
