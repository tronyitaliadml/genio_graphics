import {
  CircleDot,
  FolderOpen,
  LayoutTemplate,
  RefreshCw,
  Settings,
  Table2,
  Tags,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCodesignStore } from '../store';
import { BlocchiTab } from './cartelli/BlocchiTab';
import { BolliniTab } from './cartelli/BolliniTab';
import { GeneraTab } from './cartelli/GeneraTab';
import { ImpostazioniTab } from './cartelli/ImpostazioniTab';
import { COUNT_BADGE, PATH_BADGE, TOP_BAR, TOP_TAB } from './cartelli/styles';
import { TemplateEditor } from './cartelli/TemplateEditor';

type CartelliTab = 'editor' | 'genera' | 'bollini' | 'blocchi' | 'impostazioni';

const TABS: { id: CartelliTab; label: string; icon: typeof LayoutTemplate }[] = [
  { id: 'editor', label: 'Editor template', icon: LayoutTemplate },
  { id: 'genera', label: 'Genera', icon: Table2 },
  { id: 'bollini', label: 'Bollini', icon: CircleDot },
  { id: 'blocchi', label: 'Blocchi prezzo/rata', icon: Tags },
  { id: 'impostazioni', label: 'Impostazioni', icon: Settings },
];

function formatLoadedAt(value: number | null): string {
  if (value === null) return '';
  return new Intl.DateTimeFormat('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function shortPath(value: string | null): string {
  if (!value) return '.../cartelli-store';
  const normalized = value.replace(/\\/g, '/');
  const parts = normalized.split('/').filter((part) => part.length > 0);
  return parts.length > 2 ? `.../${parts.slice(-2).join('/')}` : normalized;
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
      <div className={TOP_BAR}>
        <div className="mr-1.5 flex shrink-0 items-center gap-[9px] pr-3.5">
          <div className="grid h-[22px] w-[22px] place-items-center rounded-[6px] bg-[var(--color-accent)] font-mono text-[12px] font-bold text-[var(--color-text-on-accent)]">
            C
          </div>
          <span className="text-[14px] font-semibold">Cartelli</span>
        </div>
        <div className="mx-2 h-[22px] w-px bg-[var(--color-border)]" />
        <nav className="flex h-full min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {TABS.map((entry) => {
            const Icon = entry.icon;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setTab(entry.id)}
                title={entry.label}
                className={`${TOP_TAB} ${
                  tab === entry.id
                    ? 'border-b-[var(--color-accent)] font-semibold text-[var(--color-accent)]'
                    : ''
                }`}
              >
                <Icon className="h-[15px] w-[15px] opacity-85" aria-hidden />
                {entry.label}
              </button>
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-[7px] text-[var(--text-xs)] text-[var(--color-text-muted)]">
          <span className={COUNT_BADGE}>
            <span className="h-[7px] w-[7px] rounded-full bg-[var(--color-accent)]" />
            <b className="font-mono font-semibold tabular-nums text-[var(--color-text-primary)]">
              {cartelli.previewArticles.length}
            </b>
            articoli
          </span>
          <span className={COUNT_BADGE}>
            <b className="font-mono font-semibold tabular-nums text-[var(--color-text-primary)]">
              {cartelli.templates.length}
            </b>
            template
          </span>
          <span className={`${PATH_BADGE} hidden lg:inline-flex`} title={cartelli.storeRoot ?? ''}>
            <FolderOpen className="h-[13px] w-[13px] shrink-0" aria-hidden />
            <span className="truncate">{shortPath(cartelli.storeRoot)}</span>
          </span>
          <div className="mx-2 h-[22px] w-px bg-[var(--color-border)]" />
          <button
            type="button"
            onClick={() => void loadCartelliBootstrap()}
            disabled={loading}
            className="inline-flex h-[26px] items-center gap-[7px] rounded-[var(--radius-md)] px-2.5 text-[12px] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-60"
          >
            <RefreshCw
              className={loading ? 'h-[15px] w-[15px] animate-spin' : 'h-[15px] w-[15px]'}
              aria-hidden
            />
            {loadedAt || 'Aggiorna'}
          </button>
        </div>
      </div>

      {cartelli.error ? (
        <div className="shrink-0 border-b border-[var(--color-error)]/30 bg-[var(--color-surface)] px-3 py-1 text-[var(--text-xs)] text-[var(--color-error)]">
          {cartelli.error}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading && cartelli.templates.length === 0 ? (
          <div className="grid min-h-0 flex-1 gap-[var(--space-2)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-4)]">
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
            fontsAvailable={cartelli.fontsAvailable}
            onReload={loadCartelliBootstrap}
          />
        ) : (
          <ImpostazioniTab
            settings={cartelli.settings}
            storeRoot={cartelli.storeRoot}
            previewArticles={cartelli.previewArticles}
            aiPromptDefaults={cartelli.aiPromptDefaults}
            onReload={loadCartelliBootstrap}
          />
        )}
      </div>
    </main>
  );
}
