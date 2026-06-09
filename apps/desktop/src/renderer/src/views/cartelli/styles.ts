// Shared Tailwind class strings for the Cartelli tabs, built on packages/ui tokens
// so the section stays visually consistent with the rest of Open CoDesign.

const BTN_BASE =
  'inline-flex h-8 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] px-[var(--space-3)] text-[var(--text-sm)] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-60';

export const BTN_GHOST = `${BTN_BASE} border border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)] shadow-[var(--shadow-soft)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]`;
export const BTN_PRIMARY = `${BTN_BASE} border border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-text-on-accent)] shadow-[var(--shadow-soft)] hover:bg-[var(--color-accent-hover)]`;
export const BTN_DANGER = `${BTN_BASE} border border-[var(--color-error)]/40 bg-[var(--color-surface-raised)] text-[var(--color-error)] hover:bg-[var(--color-error)]/10`;

export const INPUT =
  'h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-primary)] shadow-[var(--shadow-inset-soft)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const LABEL =
  'flex flex-col gap-[var(--space-1)] text-[var(--text-xs)] font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--color-text-muted)]';

export const CARD =
  'rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-3)] shadow-[var(--shadow-soft)]';

export const PANEL =
  'rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-soft)]';

export const TOP_BAR =
  'flex shrink-0 items-center gap-[var(--space-2)] border-b border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-2)] py-[var(--space-1_5)] shadow-[var(--shadow-soft)]';

export const TOP_TAB =
  'shrink-0 rounded-[var(--radius-sm)] border px-[var(--space-2_5)] py-[var(--space-1)] text-[var(--text-xs)] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const COUNT_BADGE =
  'inline-flex h-6 items-center rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-[var(--space-2)] font-mono text-[var(--text-xs)] tabular-nums text-[var(--color-text-secondary)]';

export const PATH_BADGE =
  'inline-flex h-6 min-w-0 items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-[var(--space-2)] text-[var(--text-xs)] text-[var(--color-text-muted)]';

export const TAG_BASE =
  'inline-flex h-5 items-center rounded-[var(--radius-sm)] border px-[var(--space-1_5)] font-mono text-[10px] font-semibold uppercase tracking-[var(--tracking-wide)]';

export const TAG_OK = `${TAG_BASE} border-[var(--color-success)]/35 bg-[var(--color-success)]/10 text-[var(--color-success)]`;
export const TAG_WARN = `${TAG_BASE} border-[var(--color-warning)]/35 bg-[var(--color-warning)]/10 text-[var(--color-warning)]`;
export const TAG_MUTED = `${TAG_BASE} border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]`;

export const GRID_TABLE =
  'w-full border-separate border-spacing-0 text-[var(--text-sm)] text-[var(--color-text-primary)]';

export const GRID_TH =
  'sticky top-0 z-10 border-b border-r border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-[var(--space-2)] py-[var(--space-1_5)] text-left text-[var(--text-xs)] font-semibold uppercase tracking-[var(--tracking-wide)] text-[var(--color-text-muted)]';

export const GRID_TD =
  'border-b border-r border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-[var(--space-1)] py-[var(--space-1)]';

export const GRID_INPUT =
  'h-7 w-full min-w-[120px] rounded-[var(--radius-sm)] bg-transparent px-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-primary)] focus:bg-[var(--color-surface-raised)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const PREVIEW_CARD =
  'group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-soft)] transition-colors hover:border-[var(--color-border-strong)]';

export const RAIL =
  'codesign-scroll-area min-h-0 overflow-auto border-r border-[var(--color-border)] bg-[var(--color-surface-muted)] p-[var(--space-2)]';

export const RAIL_ITEM =
  'flex min-h-8 w-full items-center justify-between rounded-[var(--radius-sm)] border border-transparent px-[var(--space-2)] text-left text-[var(--text-sm)] text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const EDITOR_TOOLBAR =
  'flex shrink-0 items-center gap-[var(--space-2)] border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-[var(--space-2)] py-[var(--space-2)]';

export const PROPS_PANEL =
  'codesign-scroll-area h-full overflow-auto bg-[var(--color-surface)] p-[var(--space-3)]';
