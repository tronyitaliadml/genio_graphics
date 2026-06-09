import { useT } from '@open-codesign/i18n';
import { Wordmark } from '@open-codesign/ui';
import { ArrowUpRight } from 'lucide-react';

export interface EmptyStateProps {
  onPickStarter: (prompt: string) => void;
}

interface Starter {
  labelKey: string;
  promptKey: string;
  descKey: string;
}

const STARTERS: Starter[] = [
  {
    labelKey: 'emptyState.starters.landing',
    promptKey: 'starterPrompts.landing',
    descKey: 'emptyState.starterDesc.landing',
  },
  {
    labelKey: 'emptyState.starters.dashboard',
    promptKey: 'starterPrompts.dashboard',
    descKey: 'emptyState.starterDesc.dashboard',
  },
  {
    labelKey: 'emptyState.starters.mobile',
    promptKey: 'starterPrompts.mobile',
    descKey: 'emptyState.starterDesc.mobile',
  },
  {
    labelKey: 'emptyState.starters.pitch',
    promptKey: 'starterPrompts.pitch',
    descKey: 'emptyState.starterDesc.pitch',
  },
  {
    labelKey: 'emptyState.starters.email',
    promptKey: 'starterPrompts.email',
    descKey: 'emptyState.starterDesc.email',
  },
  {
    labelKey: 'emptyState.starters.portfolio',
    promptKey: 'starterPrompts.portfolio',
    descKey: 'emptyState.starterDesc.portfolio',
  },
  {
    labelKey: 'emptyState.starters.casestudy',
    promptKey: 'starterPrompts.casestudy',
    descKey: 'emptyState.starterDesc.casestudy',
  },
  {
    labelKey: 'emptyState.starters.animation',
    promptKey: 'starterPrompts.animation',
    descKey: 'emptyState.starterDesc.animation',
  },
];

export function EmptyState({ onPickStarter }: EmptyStateProps) {
  const t = useT();

  return (
    <div className="h-full flex flex-col items-center justify-center overflow-y-auto select-none bg-[var(--color-background)] px-[var(--space-4)] py-[var(--space-8)]">
      <div className="my-auto flex w-full max-w-[760px] flex-col items-center px-[var(--space-8)]">
        <div className="mb-[var(--space-4)] flex flex-col items-center">
          <Wordmark size="md" />
        </div>

        <h1
          className="text-center"
          style={{
            fontFamily: 'var(--font-sans)',
            fontWeight: 650,
            fontSize: 'clamp(28px, 3vw, 40px)',
            lineHeight: 1.12,
            letterSpacing: '0',
            color: 'var(--color-text-primary)',
          }}
        >
          {t('emptyState.heading')}
        </h1>

        <p
          className="mt-[14px] text-center"
          style={{
            fontSize: '15px',
            lineHeight: 1.65,
            maxWidth: '380px',
            color: 'var(--color-text-secondary)',
          }}
        >
          {t('emptyState.subline')}
        </p>

        <div className="mt-[48px] w-full">
          <p
            className="mb-[14px] font-medium uppercase"
            style={{
              fontSize: '11px',
              letterSpacing: '0.08em',
              color: 'var(--color-text-muted)',
            }}
          >
            {t('emptyState.tryThese')}
          </p>

          <div className="grid grid-cols-4 gap-[10px]">
            {STARTERS.map((starter) => (
              <button
                key={starter.labelKey}
                type="button"
                onClick={() => onPickStarter(t(starter.promptKey))}
                className="group relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[16px] pb-[12px] pt-[14px] text-left shadow-[var(--shadow-card)] transition-all duration-200 ease-out hover:-translate-y-[2px] hover:border-[var(--color-accent)] hover:bg-[var(--color-surface-hover)] hover:shadow-[var(--shadow-medium)] active:translate-y-0 active:shadow-none"
              >
                <span
                  aria-hidden
                  className="absolute left-[12px] right-[12px] top-0 h-[2px] rounded-b-full bg-[var(--color-accent)] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                />

                <div className="flex items-start justify-between gap-[6px]">
                  <span className="text-[13px] font-medium leading-[1.35] text-[var(--color-text-primary)] transition-colors duration-150 group-hover:text-[var(--color-accent)]">
                    {t(starter.labelKey)}
                  </span>
                  <ArrowUpRight
                    className="mt-[2px] h-[12px] w-[12px] shrink-0 text-[var(--color-accent)] opacity-0 transition-opacity duration-150 group-hover:opacity-70"
                    aria-hidden
                  />
                </div>

                <span className="mt-[5px] block text-[11px] leading-[1.5] text-[var(--color-text-muted)]">
                  {t(starter.descKey)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
