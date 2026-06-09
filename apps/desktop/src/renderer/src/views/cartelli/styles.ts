// Shared Tailwind class strings for the Cartelli tabs, built on packages/ui tokens
// so the section stays visually consistent with the rest of Open CoDesign.

const BTN_BASE =
  'inline-flex h-9 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] px-[var(--space-3)] text-[var(--text-sm)] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-60';

export const BTN_GHOST = `${BTN_BASE} border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]`;
export const BTN_PRIMARY = `${BTN_BASE} bg-[var(--color-accent)] text-[var(--color-text-on-accent)] hover:opacity-90`;
export const BTN_DANGER = `${BTN_BASE} border border-[var(--color-error)]/40 bg-[var(--color-surface)] text-[var(--color-error)] hover:bg-[var(--color-error)]/10`;

export const INPUT =
  'h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const LABEL =
  'flex flex-col gap-[var(--space-1)] text-[var(--text-xs)] font-medium uppercase text-[var(--color-text-muted)]';

export const CARD =
  'rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-4)]';
