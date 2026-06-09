import { useT } from '@open-codesign/i18n';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Maximize2,
  Minimize2,
  Save,
  Type,
  X,
} from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useMemo, useState } from 'react';
import type { VisualEditStyle } from '../preview/visual-edits';
import { useCodesignStore } from '../store';

interface VisualEditInspectorProps {
  iframeRef: RefObject<HTMLIFrameElement | null>;
}

interface VisualEditDelta {
  dx?: number;
  dy?: number;
  dw?: number;
  dh?: number;
  dFont?: number;
  dz?: number;
}

function IconButton({
  label,
  children,
  onClick,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] active:scale-[var(--scale-press-down)]"
    >
      {children}
    </button>
  );
}

export function VisualEditInspector({ iframeRef }: VisualEditInspectorProps) {
  const t = useT();
  const selectedElement = useCodesignStore((s) => s.selectedElement);
  const interactionMode = useCodesignStore((s) => s.interactionMode);
  const currentDesignId = useCodesignStore((s) => s.currentDesignId);
  const pendingVisualEdits = useCodesignStore((s) => s.pendingVisualEdits);
  const savePendingVisualEdits = useCodesignStore((s) => s.savePendingVisualEdits);
  const clearCanvasElement = useCodesignStore((s) => s.clearCanvasElement);

  const selectedSelector = selectedElement?.selector ?? '';
  const pendingStyle = currentDesignId
    ? findPendingStyle(pendingVisualEdits[currentDesignId], selectedSelector)
    : null;
  const pendingCount = currentDesignId
    ? Object.values(pendingVisualEdits[currentDesignId] ?? {}).reduce(
        (total, sourceEdits) => total + Object.keys(sourceEdits).length,
        0,
      )
    : 0;
  const selectedText = useMemo(
    () => textFromOuterHTML(selectedElement?.outerHTML ?? ''),
    [selectedElement?.outerHTML],
  );
  const textValue =
    typeof pendingStyle?.textContent === 'string' ? pendingStyle.textContent : selectedText;
  const [textDraft, setTextDraft] = useState(textValue);
  const [copiedStyle, setCopiedStyle] = useState<VisualEditStyle | null>(null);
  useEffect(() => {
    setTextDraft(textValue);
  }, [selectedSelector, selectedElement?.outerHTML]);

  function postNudge(delta: VisualEditDelta): void {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { __codesign: true, type: 'VISUAL_EDIT_NUDGE', delta },
        '*',
      );
    } catch {
      /* iframe gone */
    }
  }

  function postStyle(style: VisualEditStyle): void {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        {
          __codesign: true,
          type: 'APPLY_VISUAL_STYLE',
          selector: selectedElement?.selector,
          style,
          commit: true,
        },
        '*',
      );
    } catch {
      /* iframe gone */
    }
  }

  function postUndo(): void {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { __codesign: true, type: 'VISUAL_EDIT_UNDO' },
        '*',
      );
    } catch {
      /* iframe gone */
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (interactionMode !== 'edit' || !selectedElement) return;
      if (isEditableTarget(event.target)) return;
      const step = event.shiftKey ? 10 : 1;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        postNudge({ dx: -step });
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        postNudge({ dx: step });
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        postNudge({ dy: -step });
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        postNudge({ dy: step });
        return;
      }
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        void savePendingVisualEdits();
        return;
      }
      if (key === 'z') {
        event.preventDefault();
        postUndo();
        return;
      }
      if (key === 'c') {
        event.preventDefault();
        setCopiedStyle(
          compactVisualStyle({
            ...(selectedElement.visualStyle ?? {}),
            ...(pendingStyle ?? {}),
            textContent: textDraft,
          }),
        );
        return;
      }
      if (key === 'v' && copiedStyle) {
        event.preventDefault();
        postStyle(copiedStyle);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    copiedStyle,
    interactionMode,
    pendingStyle,
    savePendingVisualEdits,
    selectedElement,
    textDraft,
  ]);

  if (interactionMode !== 'edit' || !selectedElement) return null;
  const textColor = cssColorToHex(selectedElement.visualStyle?.['color'], '#000000');
  const backgroundColor = cssColorToHex(
    selectedElement.visualStyle?.['backgroundColor'],
    '#ffffff',
  );
  const fontSize = cssPxToNumber(selectedElement.visualStyle?.['fontSize'], 16);

  function clearSelection(): void {
    try {
      iframeRef.current?.contentWindow?.postMessage({ __codesign: true, type: 'CLEAR_PIN' }, '*');
    } catch {
      /* iframe gone */
    }
    clearCanvasElement();
  }

  return (
    <div
      key={selectedElement.selector}
      className="pointer-events-auto absolute right-[var(--space-4)] top-[var(--space-4)] z-20 w-[244px] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-2)] shadow-[var(--shadow-elevated)]"
    >
      <div className="mb-[var(--space-1)] flex min-w-0 items-center justify-between gap-[var(--space-2)]">
        <div className="min-w-0 truncate text-[11px] font-medium uppercase tracking-[var(--tracking-label)] text-[var(--color-text-muted)]">
          {selectedElement.tag}
        </div>
        <button
          type="button"
          aria-label={t('preview.visualEdit.clearSelection')}
          title={t('preview.visualEdit.clearSelection')}
          onClick={clearSelection}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <button
        type="button"
        disabled={pendingCount === 0}
        onClick={() => void savePendingVisualEdits()}
        className="mb-[var(--space-2)] inline-flex h-8 w-full items-center justify-center gap-[6px] rounded-[var(--radius-sm)] bg-[var(--color-accent)] px-[var(--space-2)] text-[12px] font-medium text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Save className="h-3.5 w-3.5" aria-hidden />
        {t('preview.visualEdit.saveAll')}
        {pendingCount > 0 ? (
          <span className="tabular-nums" style={{ fontFamily: 'var(--font-mono)' }}>
            {pendingCount}
          </span>
        ) : null}
      </button>

      <div className="grid grid-cols-3 justify-items-center gap-[2px] border-b border-[var(--color-border-muted)] pb-[var(--space-2)]">
        <span />
        <IconButton label={t('preview.visualEdit.moveUp')} onClick={() => postNudge({ dy: -1 })}>
          <ArrowUp className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
        <span />
        <IconButton label={t('preview.visualEdit.moveLeft')} onClick={() => postNudge({ dx: -1 })}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
        <IconButton label={t('preview.visualEdit.moveDown')} onClick={() => postNudge({ dy: 1 })}>
          <ArrowDown className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
        <IconButton label={t('preview.visualEdit.moveRight')} onClick={() => postNudge({ dx: 1 })}>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
      </div>

      <div className="mt-[var(--space-2)] grid grid-cols-4 gap-[2px]">
        <IconButton
          label={t('preview.visualEdit.widthShrink')}
          onClick={() => postNudge({ dw: -4 })}
        >
          <Minimize2 className="h-3.5 w-3.5 rotate-90" aria-hidden />
        </IconButton>
        <IconButton label={t('preview.visualEdit.widthGrow')} onClick={() => postNudge({ dw: 4 })}>
          <Maximize2 className="h-3.5 w-3.5 rotate-90" aria-hidden />
        </IconButton>
        <IconButton
          label={t('preview.visualEdit.heightShrink')}
          onClick={() => postNudge({ dh: -4 })}
        >
          <Minimize2 className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
        <IconButton label={t('preview.visualEdit.heightGrow')} onClick={() => postNudge({ dh: 4 })}>
          <Maximize2 className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('preview.visualEdit.fontShrink')}
          onClick={() => postNudge({ dFont: -1 })}
        >
          <Type className="h-3 w-3" aria-hidden />
        </IconButton>
        <IconButton
          label={t('preview.visualEdit.fontGrow')}
          onClick={() => postNudge({ dFont: 1 })}
        >
          <Type className="h-4 w-4" aria-hidden />
        </IconButton>
        <IconButton
          label={t('preview.visualEdit.layerBackward')}
          onClick={() => postNudge({ dz: -1 })}
        >
          <ChevronsDown className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
        <IconButton
          label={t('preview.visualEdit.layerForward')}
          onClick={() => postNudge({ dz: 1 })}
        >
          <ChevronsUp className="h-3.5 w-3.5" aria-hidden />
        </IconButton>
      </div>

      <div className="mt-[var(--space-2)] grid gap-[var(--space-2)] border-t border-[var(--color-border-muted)] pt-[var(--space-2)]">
        <input
          type="text"
          value={textDraft}
          aria-label={t('preview.visualEdit.textContent')}
          title={t('preview.visualEdit.textContent')}
          onInput={(event) => {
            const next = event.currentTarget.value;
            setTextDraft(next);
            postStyle({ textContent: next });
          }}
          className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] px-[var(--space-2)] text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
        />
        <select
          defaultValue=""
          aria-label={t('preview.visualEdit.fontFamily')}
          title={t('preview.visualEdit.fontFamily')}
          onChange={(event) => {
            if (event.currentTarget.value) postStyle({ fontFamily: event.currentTarget.value });
          }}
          className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] px-[var(--space-2)] text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
        >
          <option value="">{t('preview.visualEdit.fontFamily')}</option>
          <option value="'Anton', sans-serif">Anton</option>
          <option value="Arial, sans-serif">Arial</option>
          <option value="Georgia, serif">Georgia</option>
          <option value="'Times New Roman', serif">Times</option>
          <option value="'Courier New', monospace">Courier</option>
          <option value="'Roboto', sans-serif">Roboto</option>
          <option value="'Roboto Condensed', sans-serif">Roboto Condensed</option>
          <option value="'Roboto Slab', serif">Roboto Slab</option>
          <option value="'Roboto Serif', serif">Roboto Serif</option>
          <option value="'Roboto Mono', monospace">Roboto Mono</option>
          <option value="'DM Sans', sans-serif">DM Sans</option>
          <option value="'Fraunces', serif">Fraunces</option>
        </select>
        <div className="grid grid-cols-[1fr_1fr_64px] gap-[var(--space-1)]">
          <input
            type="color"
            defaultValue={textColor}
            aria-label={t('preview.visualEdit.color')}
            title={t('preview.visualEdit.color')}
            onChange={(event) => postStyle({ color: event.currentTarget.value })}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] p-[2px]"
          />
          <input
            type="color"
            defaultValue={backgroundColor}
            aria-label={t('preview.visualEdit.backgroundColor')}
            title={t('preview.visualEdit.backgroundColor')}
            onChange={(event) => postStyle({ backgroundColor: event.currentTarget.value })}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] p-[2px]"
          />
          <select
            defaultValue=""
            aria-label={t('preview.visualEdit.fontWeight')}
            title={t('preview.visualEdit.fontWeight')}
            onChange={(event) => {
              if (event.currentTarget.value) postStyle({ fontWeight: event.currentTarget.value });
            }}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] text-center text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
          >
            <option value="">W</option>
            <option value="300">300</option>
            <option value="400">400</option>
            <option value="500">500</option>
            <option value="700">700</option>
            <option value="900">900</option>
          </select>
        </div>
        <div className="grid grid-cols-[1fr_52px_52px] gap-[var(--space-1)]">
          <input
            type="range"
            min="6"
            max="160"
            defaultValue={fontSize}
            aria-label={t('preview.visualEdit.fontSize')}
            title={t('preview.visualEdit.fontSize')}
            onChange={(event) => postStyle({ fontSize: `${event.currentTarget.value}px` })}
            className="h-8 w-full"
          />
          <input
            type="number"
            min="1"
            max="300"
            defaultValue={fontSize}
            aria-label={t('preview.visualEdit.fontSize')}
            title={t('preview.visualEdit.fontSize')}
            onChange={(event) => {
              if (event.currentTarget.value)
                postStyle({ fontSize: `${event.currentTarget.value}px` });
            }}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] px-[var(--space-1)] text-right text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
          />
          <span className="flex h-8 items-center text-[11px] text-[var(--color-text-muted)]">
            px
          </span>
        </div>
        <input
          type="text"
          aria-label={t('preview.visualEdit.textStroke')}
          title={t('preview.visualEdit.textStroke')}
          placeholder={t('preview.visualEdit.textStroke')}
          onBlur={(event) => {
            if (event.currentTarget.value.trim())
              postStyle({ textStroke: event.currentTarget.value });
          }}
          className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] px-[var(--space-2)] text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
        />
        <input
          type="text"
          aria-label={t('preview.visualEdit.textShadow')}
          title={t('preview.visualEdit.textShadow')}
          placeholder={t('preview.visualEdit.textShadow')}
          onBlur={(event) => {
            if (event.currentTarget.value.trim())
              postStyle({ textShadow: event.currentTarget.value });
          }}
          className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-background)] px-[var(--space-2)] text-[12px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
        />
      </div>
    </div>
  );
}

function findPendingStyle(
  designEdits: Record<string, Record<string, VisualEditStyle>> | undefined,
  selector: string,
): VisualEditStyle | null {
  if (!designEdits) return null;
  for (const sourceEdits of Object.values(designEdits)) {
    const style = sourceEdits[selector];
    if (style) return style;
  }
  return null;
}

function compactVisualStyle(style: VisualEditStyle): VisualEditStyle {
  const out: VisualEditStyle = {};
  for (const [key, value] of Object.entries(style) as Array<
    [keyof VisualEditStyle, string | undefined]
  >) {
    if (typeof value !== 'string') continue;
    if (key === 'textContent' || value.trim().length > 0) out[key] = value;
  }
  return out;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function textFromOuterHTML(value: string): string {
  if (typeof DOMParser !== 'undefined') {
    try {
      return new DOMParser().parseFromString(value, 'text/html').body.textContent ?? '';
    } catch {
      return '';
    }
  }
  return value.replace(/<[^>]+>/g, '').trim();
}

function cssColorToHex(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/iu.test(trimmed)) return trimmed;
  const rgb = /^rgba?\(([^)]+)\)$/iu.exec(trimmed);
  if (!rgb?.[1]) return fallback;
  const parts = rgb[1].split(',').map((part) => Number.parseFloat(part.trim()));
  if (parts.length < 3 || parts.some((part) => !Number.isFinite(part))) return fallback;
  if (parts.length >= 4 && parts[3] === 0) return fallback;
  return `#${parts
    .slice(0, 3)
    .map((part) =>
      Math.max(0, Math.min(255, Math.round(part)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function cssPxToNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.round(parsed);
}
