import { Card } from '../ui/components';

/** Platzhalter für Bereiche, die in Schritt 4 gebaut werden. */
export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <div className="pt-safe mx-auto max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+96px)]">
      <h1 className="pt-5 pb-3 text-[32px] font-bold tracking-tight">{title}</h1>
      <Card>
        <p className="text-[15px] text-muted">{text}</p>
      </Card>
    </div>
  );
}
