// Shared Tailwind class strings for the Cartelli tabs, built on packages/ui tokens
// so the section stays visually consistent with the rest of Open CoDesign.

const BTN_BASE =
  'inline-flex h-[30px] items-center gap-[7px] rounded-[var(--radius-md)] px-[13px] text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-60';

export const BTN_GHOST = `${BTN_BASE} border border-transparent bg-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]`;
export const BTN_PRIMARY = `${BTN_BASE} border border-transparent bg-[var(--color-accent)] font-semibold text-[var(--color-text-on-accent)] shadow-[var(--shadow-soft)] hover:bg-[var(--color-accent-hover)]`;
export const BTN_DANGER = `${BTN_BASE} border border-[var(--color-error)]/40 bg-[var(--color-surface-raised)] text-[var(--color-error)] hover:bg-[var(--color-error)]/10`;

export const INPUT =
  'h-7 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-[9px] text-[12.5px] text-[var(--color-text-primary)] focus:outline-none focus-visible:border-[var(--color-focus-ring)] focus-visible:ring-2 focus-visible:ring-[var(--color-accent-soft)]';

export const LABEL =
  'flex flex-col gap-[var(--space-1)] text-[var(--text-xs)] font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--color-text-muted)]';

export const CARD =
  'rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-3)] shadow-[var(--shadow-soft)]';

export const PANEL =
  'rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-soft)]';

export const TOP_BAR =
  'relative z-10 flex h-11 shrink-0 items-center gap-0 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3';

export const TOP_TAB =
  'flex h-full shrink-0 items-center gap-[7px] border-0 border-b-2 border-transparent bg-transparent px-3 text-[13px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const COUNT_BADGE =
  'inline-flex items-center gap-[6px] rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-[9px] py-1 text-[11.5px] text-[var(--color-text-secondary)]';

export const PATH_BADGE =
  'inline-flex min-w-0 max-w-[230px] items-center gap-[7px] overflow-hidden whitespace-nowrap rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-2.5 py-1 font-mono text-[11px] text-[var(--color-text-muted)]';

export const TAG_BASE =
  'inline-flex items-center rounded-[var(--radius-full)] px-[7px] py-0.5 text-[10.5px] font-semibold';

export const TAG_OK = `${TAG_BASE} bg-[var(--color-accent-soft)] text-[var(--color-accent)]`;
export const TAG_WARN = `${TAG_BASE} border-[var(--color-warning)]/35 bg-[var(--color-warning)]/10 text-[var(--color-warning)]`;
export const TAG_MUTED = `${TAG_BASE} border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]`;

export const GRID_TABLE = 'w-full border-collapse text-[12px] text-[var(--color-text-primary)]';

export const GRID_TH =
  'sticky top-0 z-10 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-2 text-left text-[11px] font-semibold uppercase tracking-[.04em] text-[var(--color-text-muted)]';

export const GRID_TD =
  'h-[31px] border-b border-r border-[var(--color-border)] p-0 even:bg-[var(--color-surface-muted)]';

export const GRID_INPUT =
  'flex h-[31px] w-full min-w-[120px] items-center bg-transparent px-2.5 text-[12px] text-[var(--color-text-primary)] focus:bg-[var(--color-surface-elevated)] focus:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-focus-ring)]';

export const PREVIEW_CARD =
  'group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-[var(--shadow-soft)] transition-colors hover:border-[var(--color-border-strong)]';

export const RAIL =
  'codesign-scroll-area flex min-h-0 flex-col overflow-auto border-r border-[var(--color-border)] bg-[var(--color-surface)]';

export const RAIL_ITEM =
  'flex w-full items-center gap-[9px] rounded-[var(--radius-sm)] px-[9px] py-[7px] text-left text-[12.5px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';

export const EDITOR_TOOLBAR =
  'absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-1 shadow-[var(--shadow-medium)]';

export const PROPS_PANEL = 'codesign-scroll-area h-full overflow-auto bg-[var(--color-surface)]';

export const RAIL_HEAD =
  'flex items-center justify-between px-3.5 pb-[9px] pt-[11px] text-[11px] uppercase tracking-[.08em] text-[var(--color-text-muted)]';

export const CANVAS_GRID =
  'relative flex min-w-0 flex-1 items-center justify-center overflow-auto bg-[var(--color-surface-muted)] bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] [background-size:22px_22px]';

export const PROPS_GROUP = 'border-b border-[var(--color-border)] px-4 py-[13px]';

export const PROPS_GROUP_TITLE =
  'mb-2.5 text-[11px] uppercase tracking-[.08em] text-[var(--color-text-muted)]';
