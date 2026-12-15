import { Component, type ErrorInfo, type ReactNode } from 'react';
import { exportAll, serializeExport } from '../db/backup';
import { db } from '../db/instance';

interface State {
  error: Error | null;
}

/** Statt weißer Seite: verständliche Meldung, und die Daten bleiben exportierbar. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unerwarteter Fehler', error, info.componentStack);
  }

  private exportData = async () => {
    try {
      const text = serializeExport(await exportAll(db));
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `training-backup-notfall-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      alert('Export hat leider nicht geklappt.');
    }
  };

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="pt-safe mx-auto max-w-md px-5 pt-12">
        <h1 className="text-[26px] font-bold">Da ist etwas schiefgelaufen</h1>
        <p className="mt-2 text-[16px] text-muted">
          Deine Daten sind sicher gespeichert. Lade die App neu. Wenn der Fehler bleibt, sichere zuerst deine Daten.
        </p>
        <div className="mt-6 space-y-2">
          <button
            type="button"
            onClick={() => location.reload()}
            className="min-h-14 w-full rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink"
          >
            Neu laden
          </button>
          <button
            type="button"
            onClick={this.exportData}
            className="min-h-14 w-full rounded-2xl bg-surface-2 text-[17px] font-medium"
          >
            Daten sichern (Export)
          </button>
        </div>
        <p className="mt-6 text-[12px] break-words text-muted">Technischer Hinweis: {this.state.error.message}</p>
      </div>
    );
  }
}
