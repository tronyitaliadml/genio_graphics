import { FileText, FolderOpen, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCodesignStore } from '../store';
import { BlocchiTab } from './cartelli/BlocchiTab';
import { BolliniTab } from './cartelli/BolliniTab';
import { GeneraTab } from './cartelli/GeneraTab';
import { ImpostazioniTab } from './cartelli/ImpostazioniTab';
import { TemplateEditor } from './cartelli/TemplateEditor';

type CartelliTab = 'editor' | 'genera' | 'bollini' | 'blocchi' | 'impostazioni';

const TABS: { id: CartelliTab; label: string; ready: boolean }[] = [
  { id: 'editor', label: 'Editor template', ready: true },
  { id: 'genera', label: 'Genera', ready: true },
  { id: 'bollini', label: 'Bollini', ready: true },
  { id: 'blocchi', label: 'Blocchi prezzo/rata', ready: true },
  { id: 'impostazioni', label: 'Impostazioni', ready: true },
];

function formatLoadedAt(value: number | null): string {
  if (value === null) return '';
  return new Intl.DateTimeFormat('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function CartelliView() {
  const cartelli = useCodesignStore((state) => state.cartelli);
  const loadCartelliBootstrap = useCodesignStore((state) => state.loadCartelliBootstrap);

  useEffect(() => {
    if (cartelli.status === 'idle') {
      void loadCartelliBootstrap();
    }
  }, [cartelli.status, loadCartelliBootstrap]);

  const [tab, setTab] = useState<CartelliTab>('editor');
  const loading = cartelli.status === 'loading';
  const loadedAt = formatLoadedAt(cartelli.loadedAt);

  return (
    <main className="flex h-full flex-col overflow-hidden bg-[var(--color-background)] text-[var(--color-text-primary)]">
      <div className="flex shrink-0 items-center gap-[var(--space-3)] border-b border-[var(--color-border)] px-[var(--space-3)] py-[var(--space-1_5)]">
        <div className="flex shrink-0 items-center gap-[var(--space-1_5)] text-[var(--text-sm)] font-semibold">
          <FileText className="h-4 w-4 text-[var(--color-text-muted)]" aria-hidden />
          Cartelli
        </div>
        <nav className="flex min-w-0 flex-1 items-center gap-[var(--space-1)] overflow-x-auto">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setTab(entry.id)}
              title={entry.ready ? entry.label : `${entry.label} (in arrivo)`}
              className={`shrink-0 rounded-[var(--radius-sm)] px-[var(--space-2_5)] py-[var(--space-1)] text-[var(--text-sm)] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] ${
                tab === entry.id
                  ? 'bg-[var(--color-accent-soft)] text-[var(--color-text-primary)]'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              {entry.label}
              {entry.ready ? '' : ' ·'}
            </button>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-[var(--space-3)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
          <span className="tabular-nums">
            T {cartelli.templates.length} · B {cartelli.bollini.length}
          </span>
          <span
            className="hidden max-w-[280px] items-center gap-[var(--space-1)] lg:flex"
            title={cartelli.storeRoot ?? ''}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">{cartelli.storeRoot ?? '—'}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadCartelliBootstrap()}
            disabled={loading}
            className="inline-flex h-7 items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-2)] text-[var(--text-xs)] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-60"
          >
            <RefreshCw
              className={loading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
              aria-hidden
            />
            {loadedAt || 'Aggiorna'}
          </button>
        </div>
      </div>

      {cartelli.error ? (
        <div className="shrink-0 border-b border-[var(--color-error)]/30 bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-error)]">
          {cartelli.error}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-[var(--space-2)]">
        {loading && cartelli.templates.length === 0 ? (
          <div className="grid min-h-0 flex-1 gap-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-4)]">
            {Array.from({ length: 7 }, (_, index) => (
              <div
                key={index}
                className="h-14 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] shimmer"
              />
            ))}
          </div>
        ) : tab === 'editor' ? (
          <TemplateEditor
            templates={cartelli.templates}
            previewArticles={cartelli.previewArticles}
            settings={cartelli.settings}
            onReload={loadCartelliBootstrap}
          />
        ) : tab === 'genera' ? (
          <GeneraTab
            templates={cartelli.templates}
            priceBlocks={cartelli.priceBlocks}
            rateBlocks={cartelli.rateBlocks}
          />
        ) : tab === 'bollini' ? (
          <BolliniTab bollini={cartelli.bollini} onReload={loadCartelliBootstrap} />
        ) : tab === 'blocchi' ? (
          <BlocchiTab
            priceBlocks={cartelli.priceBlocks}
            rateBlocks={cartelli.rateBlocks}
            onReload={loadCartelliBootstrap}
          />
        ) : tab === 'impostazioni' ? (
          <ImpostazioniTab
            settings={cartelli.settings}
            storeRoot={cartelli.storeRoot}
            onReload={loadCartelliBootstrap}
          />
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] text-[var(--text-sm)] text-[var(--color-text-muted)]">
            Scheda «{TABS.find((entry) => entry.id === tab)?.label}» in arrivo.
          </div>
        )}
      </div>
    </main>
  );
}
