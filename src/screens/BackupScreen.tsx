import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { importAll, makeExportFile, readAll, serializeExport } from '../db/backup';
import { parseImport, type ParseResult } from '../db/importFile';
import { db } from '../db/instance';
import { updateSettings } from '../db/repo';
import { backupFileName, claudeText, daysAgoText, toCsv } from '../domain/report';
import { diffDays, formatDate, formatTime, todayLocal, toLocalDate } from '../lib/date';
import { Button, Card, Eyebrow, Sheet } from '../ui/components';
import { useBusy } from '../ui/hooks';
import { IconDown, IconUp } from '../ui/icons';
import { Page } from '../ui/Page';
import { paths } from '../ui/router';
import { copyText, shareOrDownload } from '../ui/share';
import { useToast } from '../ui/toast';

const MAX_FILE_BYTES = 100 * 1024 * 1024;

type Preview = Extract<ParseResult, { ok: true }>;

function exportedLabel(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return `${formatDate(toLocalDate(new Date(t)))}, ${formatTime(t)} Uhr`;
}

/**
 * Datensicherung: Die Daten liegen nur auf diesem Gerät.
 * Alles für Export und „Für Claude“ liegt schon bereit, damit Teilen und Kopieren
 * direkt beim Tippen passieren (iPhone verlangt das).
 */
export function BackupScreen() {
  const data = useLiveQuery(() => readAll(db), []);
  const [busy, run] = useBusy();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void navigator.storage?.persisted?.().then((p) => alive && setPersisted(p), () => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const today = todayLocal();
  const text = useMemo(
    () => (data ? claudeText({ today, sessions: data.sessions, runLogs: data.runLogs, bodyweights: data.bodyweights }) : ''),
    [data, today],
  );

  if (!data) return <div className="h-dvh" />;

  const settings = data.settings[0];
  const last = settings?.lastBackupAt ?? null;
  const doneSessions = data.sessions.filter((s) => s.status === 'done').length;
  const active = data.sessions.some((s) => s.status === 'active');

  const exportJson = () =>
    void run(async () => {
      const now = Date.now();
      const file = makeExportFile(data, now);
      const result = await shareOrDownload(backupFileName(todayLocal(now), 'json'), serializeExport(file), 'application/json');
      if (result === 'cancelled') return;
      await updateSettings(db, { lastBackupAt: now });
      toast(result === 'shared' ? 'Sicherung erstellt' : 'Sicherung heruntergeladen');
    });

  const exportCsv = () =>
    void run(async () => {
      const result = await shareOrDownload(backupFileName(today, 'csv'), toCsv(data.sessions, data.runLogs), 'text/csv');
      if (result !== 'cancelled') toast('Tabelle exportiert');
    });

  const copyForClaude = () =>
    void run(async () => {
      if (await copyText(text)) toast('Kopiert – jetzt in einen Chat mit Claude einfügen');
      else setManualCopy(true);
    });

  const onFile = (file: File | undefined) => {
    if (!file) return;
    void run(async () => {
      if (file.size > MAX_FILE_BYTES) {
        setImportError('Die Datei ist zu groß für eine Sicherung dieser App.');
        return;
      }
      let content: string;
      try {
        content = await file.text();
      } catch {
        setImportError('Die Datei ließ sich nicht lesen.');
        return;
      }
      const result = parseImport(content);
      if (result.ok) setPreview(result);
      else setImportError(result.error);
    });
  };

  const confirmImport = () => {
    if (!preview) return;
    const file = preview.file;
    void run(async () => {
      const before = makeExportFile(await readAll(db), Date.now());
      // Der bisherige Zeitpunkt der letzten Sicherung bleibt beim Rückgängigmachen erhalten.
      before.data.settings = before.data.settings.map((s) => ({ ...s, lastBackupAt: last }));
      try {
        await importAll(db, file);
      } catch {
        setPreview(null);
        setImportError('Beim Einlesen ist etwas schiefgegangen. Deine Daten wurden nicht verändert.');
        return;
      }
      setPreview(null);
      toast(
        `Sicherung eingelesen: ${file.data.sessions.length} Trainings`,
        { label: 'Rückgängig', run: () => void importAll(db, before) },
        10_000,
      );
    });
  };

  return (
    <Page title="Datensicherung" backTo={paths.more}>
      <Card>
        <Eyebrow>Sichern</Eyebrow>
        <p className="mt-1 text-[16px]">
          Letzte Sicherung:{' '}
          <strong>{last === null ? 'noch keine' : `${daysAgoText(diffDays(todayLocal(last), today))} (${formatDate(todayLocal(last))})`}</strong>
        </p>
        <p className="mt-1 text-[14px] text-muted">
          Deine Daten liegen nur auf diesem Gerät. Speichere die Sicherung an einem zweiten Ort, z. B. in iCloud Drive oder
          Google Drive. Am iPhone im Teilen-Menü „In Dateien sichern“ wählen.
        </p>
        <Button variant="primary" size="lg" className="mt-3 w-full" disabled={busy} onClick={exportJson}>
          Sicherung erstellen
        </Button>
      </Card>

      <Card>
        <Eyebrow>Sicherung einlesen</Eyebrow>
        <p className="mt-1 text-[14px] text-muted">
          Ersetzt alle Daten auf diesem Gerät. Die Datei wird vorher komplett geprüft – eine beschädigte Datei ändert nichts.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Sicherungsdatei auswählen"
          tabIndex={-1}
          onChange={(e) => {
            onFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Button className="mt-3 w-full" disabled={busy} onClick={() => fileInput.current?.click()}>
          Datei auswählen
        </Button>
      </Card>

      <Card>
        <Eyebrow>Für Claude</Eyebrow>
        <p className="mt-1 text-[14px] text-muted">
          Kopiert die letzten 4 Wochen als Text: Trainings, Läufe und Körpergewicht. Füge ihn in einen Chat mit Claude ein und
          frag zum Beispiel, wie du weiter steigern solltest.
        </p>
        <Button variant="primary" className="mt-3 w-full" disabled={busy} onClick={copyForClaude}>
          Für Claude kopieren
        </Button>
        <button
          type="button"
          onClick={() => setShowText(!showText)}
          aria-expanded={showText}
          className="mt-1 flex min-h-12 w-full items-center justify-center gap-1 text-[15px] text-muted"
        >
          {showText ? 'Text ausblenden' : 'Text ansehen'} {showText ? <IconUp size={18} /> : <IconDown size={18} />}
        </button>
        {showText && (
          <pre className="max-h-80 overflow-auto rounded-xl bg-surface-2 p-3 text-[13px] leading-snug whitespace-pre-wrap">{text}</pre>
        )}
      </Card>

      <Card>
        <Eyebrow>Tabelle</Eyebrow>
        <p className="mt-1 text-[14px] text-muted">
          Alle Sätze und Läufe als CSV für Excel oder Numbers. Zum Wiederherstellen ist die Sicherung oben da.
        </p>
        <Button className="mt-3 w-full" disabled={busy || (doneSessions === 0 && data.runLogs.length === 0)} onClick={exportCsv}>
          Als Tabelle exportieren
        </Button>
      </Card>

      <Card>
        <Eyebrow>Speicher</Eyebrow>
        <p className="mt-1 text-[14px] text-muted">
          {persisted
            ? 'Der Browser hat zugesagt, die Daten nicht von selbst zu löschen.'
            : 'Der Browser darf die Daten bei Speicherplatzmangel löschen. Als App auf dem Home-Bildschirm und mit regelmäßigen Sicherungen bist du auf der sicheren Seite.'}
        </p>
        {persisted === false && typeof navigator.storage?.persist === 'function' && (
          <Button
            className="mt-3 w-full"
            onClick={() =>
              void navigator.storage.persist().then((p) => {
                setPersisted(p);
                toast(p ? 'Daten werden dauerhaft gespeichert' : 'Der Browser hat abgelehnt – bitte regelmäßig sichern');
              })
            }
          >
            Dauerhaft speichern anfragen
          </Button>
        )}
      </Card>

      <Sheet open={!!preview} onClose={() => setPreview(null)} title="Sicherung einlesen?">
        {preview && (
          <div>
            <p className="text-[15px]">Sicherung vom {exportedLabel(preview.summary.exportedAt)}</p>
            <ul className="mt-2 space-y-1 text-[15px]">
              <li>
                <strong className="tnum">{preview.summary.sessions}</strong> Trainings
                {preview.summary.firstDate && preview.summary.lastDate && (
                  <span className="text-muted">
                    {' '}
                    ({formatDate(preview.summary.firstDate)} – {formatDate(preview.summary.lastDate)})
                  </span>
                )}
              </li>
              <li>
                <strong className="tnum">{preview.file.data.runLogs.filter((r) => r.done).length}</strong> abgehakte Läufe
              </li>
              <li>
                <strong className="tnum">{preview.summary.bodyweights}</strong> Einträge Körpergewicht
              </li>
              <li>
                <strong className="tnum">{preview.summary.templates}</strong> Einheiten, <strong className="tnum">{preview.summary.exercises}</strong>{' '}
                Übungen
              </li>
            </ul>
            <div className="mt-3 rounded-xl bg-danger/10 p-3 text-[14px]">
              Alle Daten auf diesem Gerät werden ersetzt (jetzt: {doneSessions} Trainings).
              {doneSessions > preview.summary.sessions && ' Achtung: Auf dem Gerät sind mehr Trainings als in der Datei.'}
              {active && ' Dein laufendes Training wird dabei ebenfalls ersetzt.'}
            </div>
            <Button variant="primary" size="lg" className="mt-3 w-full" disabled={busy} onClick={confirmImport}>
              Daten ersetzen
            </Button>
            <Button variant="ghost" className="mt-1 w-full" onClick={() => setPreview(null)}>
              Abbrechen
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet open={importError !== null} onClose={() => setImportError(null)} title="Nicht eingelesen">
        <p className="text-[16px]">{importError}</p>
        <p className="mt-2 text-[15px] text-muted">Deine Daten wurden nicht verändert.</p>
        <Button className="mt-3 w-full" onClick={() => setImportError(null)}>
          OK
        </Button>
      </Sheet>

      <Sheet open={manualCopy} onClose={() => setManualCopy(false)} title="Text kopieren">
        <p className="text-[15px] text-muted">Automatisches Kopieren ging nicht. Text gedrückt halten, „Alles auswählen“, dann „Kopieren“.</p>
        <textarea
          readOnly
          value={text}
          aria-label="Text für Claude"
          onFocus={(e) => e.currentTarget.select()}
          className="mt-2 h-64 w-full rounded-xl bg-surface-2 p-3 text-[16px]"
        />
      </Sheet>
    </Page>
  );
}
