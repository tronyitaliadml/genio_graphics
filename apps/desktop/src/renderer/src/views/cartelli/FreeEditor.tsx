import type {
  Article,
  BlockElement,
  PriceBlockRecord,
  RateBlockRecord,
  TemplateRecord,
  Zone,
} from '@open-codesign/cartelli-engine';
import type Konva from 'konva';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Group, Image as KImage, Layer, Rect, Stage, Text, Transformer } from 'react-konva';
import { base64ToBytes } from './browser-io';
import { ColorField } from './ColorField';
import { BTN_GHOST, BTN_PRIMARY, INPUT, LABEL } from './styles';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

type FreeZone = Zone & {
  __key: string;
  id?: number | string;
  zone_id?: number | string;
  internal_overrides?: Record<number, Partial<BlockElement>>;
};
type IntOvr = Record<string, Record<number, Partial<BlockElement>>>;
type Selection =
  | { kind: 'zone'; zoneId: string }
  | { kind: 'el'; zoneId: string; idx: number }
  | null;
interface FreeHistorySnapshot {
  zones: FreeZone[];
  intOvr: IntOvr;
}
interface ClipboardRect {
  kind: 'zone' | 'el';
  rect: { x: number; y: number; w: number; h: number };
}

interface RenderItem {
  key: string;
  kind: 'zone' | 'el';
  zoneId: string;
  idx?: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  ctx?: { rx: number; ry: number; fx: number; fy: number };
}

const TEXT_ZONES = ['title', 'description', 'bullets', 'flash', 'date', 'codice', 'text_free'];
const HANDLE_ZONE = '#3b82f6';
const HANDLE_ELEMENT = '#f59e0b';
const HANDLE_SELECTED = '#ec4899';
const HANDLE_SELECTED_FILL = 'rgba(236,72,153,.12)';

function blockRenderArea(
  zx: number,
  zy: number,
  zw: number,
  zh: number,
  bgW: number,
  bgH: number,
): [number, number, number, number] {
  const pr = bgW / bgH;
  const zr = zw / zh;
  if (zr > pr) {
    const rh = zh;
    const rw = zh * pr;
    return [zx + (zw - rw) / 2, zy, rw, rh];
  }
  const rw = zw;
  const rh = zw / pr;
  return [zx, zy + (zh - rh) / 2, rw, rh];
}

function cloneZones(template: TemplateRecord): FreeZone[] {
  return template.zones.map((zone, index) => {
    const z = zone as FreeZone;
    const zoneType = z.zone_type ?? z.type;
    return {
      ...z,
      ...(zoneType ? { zone_type: zoneType } : {}),
      __key: String(z.id ?? z.zone_id ?? `idx${index}`),
    };
  });
}

function cloneFreeZones(zones: FreeZone[]): FreeZone[] {
  return zones.map((zone) => ({
    ...zone,
    ...(zone.internal_overrides
      ? {
          internal_overrides: Object.fromEntries(
            Object.entries(zone.internal_overrides).map(([idx, patch]) => [idx, { ...patch }]),
          ),
        }
      : {}),
  }));
}

function cloneIntOvr(value: IntOvr): IntOvr {
  const copy: IntOvr = {};
  for (const [zoneId, map] of Object.entries(value)) {
    const zoneCopy: Record<number, Partial<BlockElement>> = {};
    for (const [idx, patch] of Object.entries(map)) {
      zoneCopy[Number(idx)] = { ...patch };
    }
    copy[zoneId] = zoneCopy;
  }
  return copy;
}

function parseElements(json: string | undefined): BlockElement[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as BlockElement[]) : [];
  } catch {
    return [];
  }
}

export interface FreeEditorProps {
  template: TemplateRecord;
  article: Article;
  priceBlocks: Record<string, PriceBlockRecord>;
  rateBlocks: Record<string, RateBlockRecord>;
  onClose: () => void;
  onSaved: (pdfBase64: string) => void;
}

export function FreeEditor({
  template,
  article,
  priceBlocks,
  rateBlocks,
  onClose,
  onSaved,
}: FreeEditorProps) {
  const [zones, setZones] = useState<FreeZone[]>(() => cloneZones(template));
  const [intOvr, setIntOvr] = useState<IntOvr>({});
  const [sel, setSel] = useState<Selection>(null);
  const [pdfCanvas, setPdfCanvas] = useState<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [future, setFuture] = useState(true);
  const transformerRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Record<string, Konva.Group>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const regenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyRef = useRef<FreeHistorySnapshot[]>([]);
  const clipboardRef = useRef<ClipboardRect | null>(null);
  const api = window.codesign?.cartelli;

  const ds = 2.0 * zoom;
  const pageW = template.page_width_mm * ds;
  const pageH = template.page_height_mm * ds;

  const zonesForGen = useMemo(
    () =>
      zones.map((z) => {
        const ovr = intOvr[z.__key];
        return ovr ? { ...z, internal_overrides: ovr } : z;
      }),
    [zones, intOvr],
  );

  const items = useMemo<RenderItem[]>(() => {
    const out: RenderItem[] = [];
    for (const z of zones) {
      if (z.visible === false) continue;
      const type = z.zone_type ?? z.type ?? '';
      out.push({
        key: `z:${z.__key}`,
        kind: 'zone',
        zoneId: z.__key,
        label: type,
        x: z.x_mm,
        y: z.y_mm,
        w: z.w_mm,
        h: z.h_mm,
      });
      if (type !== 'price_block' && type !== 'rate_block') continue;
      const keyword =
        type === 'price_block'
          ? String(article['blocco_prezzo'] ?? '')
          : String(z.rate_keyword ?? '');
      const source = type === 'price_block' ? priceBlocks : rateBlocks;
      const block =
        source[keyword] ??
        Object.values(source).find((b) => b.keyword.toLowerCase() === keyword.toLowerCase());
      if (!block) continue;
      const bgW = Number(block.bg_w_mm ?? 100);
      const bgH = Number(block.bg_h_mm ?? 50);
      const [rx, ry, rw, rh] = blockRenderArea(z.x_mm, z.y_mm, z.w_mm, z.h_mm, bgW, bgH);
      const fx = rw / bgW;
      const fy = rh / bgH;
      parseElements(block.elements_json).forEach((el0, idx) => {
        const override = intOvr[z.__key]?.[idx];
        const el = override ? { ...el0, ...override } : el0;
        out.push({
          key: `e:${z.__key}:${idx}`,
          kind: 'el',
          zoneId: z.__key,
          idx,
          label: el.field ?? 'testo',
          x: rx + (el.x_mm ?? 0) * fx,
          y: ry + (el.y_mm ?? 0) * fy,
          w: (el.w_mm ?? 40) * fx,
          h: (el.h_mm ?? 10) * fy,
          ctx: { rx, ry, fx, fy },
        });
      });
    }
    return out;
  }, [zones, intOvr, article, priceBlocks, rateBlocks]);

  const selKey = sel
    ? sel.kind === 'zone'
      ? `z:${sel.zoneId}`
      : `e:${sel.zoneId}:${sel.idx}`
    : null;
  const selItem = items.find((it) => it.key === selKey) ?? null;
  const selZone = sel?.kind === 'zone' ? (zones.find((z) => z.__key === sel.zoneId) ?? null) : null;

  function selectItem(item: RenderItem): void {
    setSel(
      item.kind === 'zone'
        ? { kind: 'zone', zoneId: item.zoneId }
        : { kind: 'el', zoneId: item.zoneId, idx: item.idx ?? 0 },
    );
  }

  function itemHandleClass(item: RenderItem): string {
    if (item.key === selKey) return 'bg-[var(--cartelli-handle-selected)]';
    return item.kind === 'el'
      ? 'bg-[var(--cartelli-handle-element)]'
      : 'bg-[var(--cartelli-handle-zone)]';
  }

  const regen = useCallback(async (): Promise<void> => {
    if (!api) return;
    setBusy(true);
    try {
      const result = await api.generate({ ...template, zones: zonesForGen }, article);
      const bytes = base64ToBytes(result.pdfBase64);
      const doc = await pdfjs.getDocument({ data: bytes }).promise;
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: 3 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const context = canvas.getContext('2d');
      if (context) {
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        setPdfCanvas(canvas);
      }
    } finally {
      setBusy(false);
    }
  }, [api, template, article, zonesForGen]);

  // Regenerate (debounced) on every edit.
  useEffect(() => {
    if (regenTimer.current) clearTimeout(regenTimer.current);
    regenTimer.current = setTimeout(() => void regen(), 140);
    return () => {
      if (regenTimer.current) clearTimeout(regenTimer.current);
    };
  }, [regen]);

  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selKey ? nodeRefs.current[selKey] : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selKey]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((z) => Math.min(6, Math.max(0.4, z * (event.deltaY < 0 ? 1.12 : 0.89))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const pushHistory = useCallback((): void => {
    historyRef.current.push({ zones: cloneFreeZones(zones), intOvr: cloneIntOvr(intOvr) });
    if (historyRef.current.length > 50) historyRef.current.shift();
  }, [zones, intOvr]);

  const undo = useCallback((): void => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    setZones(previous.zones);
    setIntOvr(previous.intOvr);
    setSel((current) => {
      if (!current) return null;
      return previous.zones.some((zone) => zone.__key === current.zoneId) ? current : null;
    });
  }, []);

  const commitZone = useCallback(
    (zoneId: string, patch: Partial<Zone>): void => {
      pushHistory();
      setZones((zs) => zs.map((z) => (z.__key === zoneId ? { ...z, ...patch } : z)));
    },
    [pushHistory],
  );
  const commitEl = useCallback(
    (
      zoneId: string,
      idx: number,
      ctx: { rx: number; ry: number; fx: number; fy: number },
      rect: { x: number; y: number; w: number; h: number },
    ): void => {
      pushHistory();
      const patch: Partial<BlockElement> = {
        x_mm: (rect.x - ctx.rx) / ctx.fx,
        y_mm: (rect.y - ctx.ry) / ctx.fy,
        w_mm: rect.w / ctx.fx,
        h_mm: rect.h / ctx.fy,
      };
      setIntOvr((o) => ({
        ...o,
        [zoneId]: { ...(o[zoneId] ?? {}), [idx]: { ...(o[zoneId]?.[idx] ?? {}), ...patch } },
      }));
    },
    [pushHistory],
  );
  function patchEl(patch: Partial<BlockElement>): void {
    if (sel?.kind !== 'el') return;
    const { zoneId, idx } = sel;
    pushHistory();
    setIntOvr((o) => ({
      ...o,
      [zoneId]: { ...(o[zoneId] ?? {}), [idx]: { ...(o[zoneId]?.[idx] ?? {}), ...patch } },
    }));
  }

  const copySelection = useCallback((): void => {
    if (!sel || !selItem) return;
    clipboardRef.current = {
      kind: sel.kind === 'zone' ? 'zone' : 'el',
      rect: { x: selItem.x, y: selItem.y, w: selItem.w, h: selItem.h },
    };
  }, [sel, selItem]);

  const pasteSelection = useCallback((): void => {
    const copied = clipboardRef.current;
    if (!copied || !sel || !selItem) return;
    const selectedKind = sel.kind === 'zone' ? 'zone' : 'el';
    if (copied.kind !== selectedKind) return;
    const rect = {
      x: copied.rect.x + 3,
      y: copied.rect.y + 3,
      w: copied.rect.w,
      h: copied.rect.h,
    };
    if (sel.kind === 'zone') {
      commitZone(sel.zoneId, {
        x_mm: rect.x,
        y_mm: rect.y,
        w_mm: rect.w,
        h_mm: rect.h,
      });
      return;
    }
    if (selItem.ctx) {
      commitEl(sel.zoneId, sel.idx, selItem.ctx, rect);
    }
  }, [sel, selItem, commitZone, commitEl]);

  // Arrow nudge.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') {
          event.preventDefault();
          undo();
          return;
        }
        if (key === 'c') {
          event.preventDefault();
          copySelection();
          return;
        }
        if (key === 'v') {
          event.preventDefault();
          pasteSelection();
          return;
        }
      }
      if (!sel || !selKey) return;
      const step = event.shiftKey ? 5 : 1;
      const moves: Record<string, [number, number]> = {
        arrowleft: [-step, 0],
        arrowright: [step, 0],
        arrowup: [0, -step],
        arrowdown: [0, step],
      };
      const move = moves[key];
      if (!move) return;
      event.preventDefault();
      const it = items.find((i) => i.key === selKey);
      if (!it) return;
      if (sel.kind === 'zone')
        commitZone(sel.zoneId, { x_mm: it.x + move[0], y_mm: it.y + move[1] });
      else if (it.ctx)
        commitEl(sel.zoneId, sel.idx, it.ctx, {
          x: it.x + move[0],
          y: it.y + move[1],
          w: it.w,
          h: it.h,
        });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sel, selKey, items, commitZone, commitEl, undo, copySelection, pasteSelection]);

  function buildOverride(): Record<string, unknown> {
    const ov: Record<string, Record<string, unknown>> = {};
    for (const z of zones) ov[z.__key] = { x_mm: z.x_mm, y_mm: z.y_mm, w_mm: z.w_mm, h_mm: z.h_mm };
    for (const [zid, map] of Object.entries(intOvr))
      ov[zid] = { ...(ov[zid] ?? {}), internal: map };
    return ov;
  }

  async function onSave(): Promise<void> {
    if (!api) return;
    setBusy(true);
    try {
      const codice = String(article['codice_prodotto'] ?? '');
      if (template.id > 0 && codice.length > 0) {
        await api.saveArticleMemory({
          codice_prodotto: codice,
          template_id: template.id,
          zones_override: buildOverride(),
          confirmed: future,
        });
      }
      const result = await api.generate({ ...template, zones: zonesForGen }, article);
      onSaved(result.pdfBase64);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[var(--color-background)]">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3">
        <strong className="text-[13px]">
          Ritocco — {String(article['codice_prodotto'] ?? '')}
        </strong>
        <span className="text-[var(--text-xs)] text-[var(--color-text-muted)]">
          trascina ogni elemento · frecce (Shift x5) · Ctrl+C/V/Z · Ctrl+rotella{' '}
          {busy ? '· ...' : ''}
        </span>
        <div className="ml-auto flex items-center gap-2 text-[11.5px] text-[var(--color-text-muted)]">
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => setZoom((z) => Math.max(0.4, z * 0.89))}
          >
            −
          </button>
          <span className="w-10 text-center font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => setZoom((z) => Math.min(6, z * 1.12))}
          >
            +
          </button>
          <button type="button" className={BTN_GHOST} onClick={() => setZoom(1)}>
            Adatta
          </button>
          <label className="flex items-center gap-[var(--space-1)]">
            <input
              type="checkbox"
              checked={future}
              onChange={(event) => setFuture(event.target.checked)}
            />
            Riapplica import
          </label>
          <button type="button" className={BTN_GHOST} onClick={onClose}>
            Chiudi
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            onClick={() => void onSave()}
          >
            Salva
          </button>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[210px_minmax(0,1fr)_210px]">
        <aside className="codesign-scroll-area min-h-0 overflow-auto border-r border-[var(--color-border)] bg-[var(--color-surface)] p-[var(--space-2)]">
          <div className="mb-[var(--space-2)] px-[var(--space-1)] text-[var(--text-xs)] font-semibold uppercase tracking-[var(--tracking-wide)] text-[var(--color-text-muted)]">
            Layer
          </div>
          <div className="grid gap-[var(--space-1)]">
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => selectItem(item)}
                className={`flex min-h-8 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border px-[var(--space-2)] text-left text-[var(--text-xs)] transition-colors ${
                  item.key === selKey
                    ? 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-primary)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:border-[var(--color-border)] hover:bg-[var(--color-surface-hover)]'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-[var(--radius-full)] ${itemHandleClass(item)}`}
                />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="font-mono text-[10px] uppercase text-[var(--color-text-muted)]">
                  {item.kind}
                </span>
              </button>
            ))}
          </div>
        </aside>
        <div
          ref={scrollRef}
          className="flex min-h-0 items-center justify-center overflow-auto bg-[var(--color-surface-muted)] bg-[linear-gradient(45deg,rgba(127,127,127,.05)_25%,transparent_25%,transparent_75%,rgba(127,127,127,.05)_75%),linear-gradient(45deg,rgba(127,127,127,.05)_25%,transparent_25%,transparent_75%,rgba(127,127,127,.05)_75%)] bg-[length:26px_26px] bg-[position:0_0,13px_13px] p-6"
        >
          <Stage
            width={pageW}
            height={pageH}
            className="shadow-[var(--shadow-medium)]"
            style={{ background: '#ffffff' }}
            onMouseDown={(event) => {
              if (event.target === event.target.getStage()) setSel(null);
            }}
          >
            <Layer listening={false}>
              {pdfCanvas ? <KImage image={pdfCanvas} width={pageW} height={pageH} /> : null}
            </Layer>
            <Layer>
              {items.map((it) => {
                const isSel = it.key === selKey;
                return (
                  <Group
                    key={it.key}
                    x={it.x * ds}
                    y={it.y * ds}
                    draggable
                    ref={(node) => {
                      if (node) nodeRefs.current[it.key] = node;
                    }}
                    onMouseDown={(event) => {
                      event.cancelBubble = true;
                      selectItem(it);
                    }}
                    onClick={(event) => {
                      event.cancelBubble = true;
                      selectItem(it);
                    }}
                    onDragEnd={(event) => {
                      const nx = event.target.x() / ds;
                      const ny = event.target.y() / ds;
                      if (it.kind === 'zone') commitZone(it.zoneId, { x_mm: nx, y_mm: ny });
                      else if (it.ctx)
                        commitEl(it.zoneId, it.idx ?? 0, it.ctx, {
                          x: nx,
                          y: ny,
                          w: it.w,
                          h: it.h,
                        });
                    }}
                    onTransformEnd={(event) => {
                      const node = event.target;
                      const nw = it.w * node.scaleX();
                      const nh = it.h * node.scaleY();
                      node.scaleX(1);
                      node.scaleY(1);
                      const nx = node.x() / ds;
                      const ny = node.y() / ds;
                      if (it.kind === 'zone')
                        commitZone(it.zoneId, { x_mm: nx, y_mm: ny, w_mm: nw, h_mm: nh });
                      else if (it.ctx)
                        commitEl(it.zoneId, it.idx ?? 0, it.ctx, { x: nx, y: ny, w: nw, h: nh });
                    }}
                  >
                    <Rect
                      width={it.w * ds}
                      height={it.h * ds}
                      fill={isSel ? HANDLE_SELECTED_FILL : 'rgba(0,0,0,0.001)'}
                      stroke={
                        isSel ? HANDLE_SELECTED : it.kind === 'el' ? HANDLE_ELEMENT : HANDLE_ZONE
                      }
                      strokeWidth={isSel ? 1.5 : 0.8}
                      dash={isSel ? [] : [4, 3]}
                    />
                    {isSel ? (
                      <Text text={it.label} fontSize={10} fill={HANDLE_SELECTED} y={-13} />
                    ) : null}
                  </Group>
                );
              })}
              <Transformer
                ref={transformerRef}
                rotateEnabled={false}
                keepRatio={false}
                anchorSize={8}
                borderStroke={HANDLE_SELECTED}
                anchorStroke={HANDLE_SELECTED}
                anchorFill="#ffffff"
                boundBoxFunc={(oldBox, newBox) =>
                  newBox.width < 6 || newBox.height < 6 ? oldBox : newBox
                }
              />
            </Layer>
          </Stage>
        </div>
        <div className="codesign-scroll-area min-h-0 overflow-auto border-l border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="border-b border-[var(--color-border)] p-[var(--space-3)]">
            <div className="mb-[var(--space-2)] text-[var(--text-xs)] font-semibold uppercase tracking-[var(--tracking-wide)] text-[var(--color-text-muted)]">
              Legenda
            </div>
            <div className="grid gap-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-text-secondary)]">
              <div className="flex items-center gap-[var(--space-2)]">
                <span className="h-2.5 w-2.5 rounded-[var(--radius-full)] bg-[var(--cartelli-handle-zone)]" />
                Zona template
              </div>
              <div className="flex items-center gap-[var(--space-2)]">
                <span className="h-2.5 w-2.5 rounded-[var(--radius-full)] bg-[var(--cartelli-handle-element)]" />
                Voce interna blocco
              </div>
              <div className="flex items-center gap-[var(--space-2)]">
                <span className="h-2.5 w-2.5 rounded-[var(--radius-full)] bg-[var(--cartelli-handle-selected)]" />
                Selezione attiva
              </div>
            </div>
          </div>
          {!selItem ? (
            <div className="text-[var(--text-sm)] text-[var(--color-text-muted)]">
              Clicca un elemento sul cartello (zona o voce interna del blocco) per spostarlo o
              modificarlo. Usa le frecce per la precisione.
            </div>
          ) : (
            <div className="flex flex-col gap-[var(--space-2)]">
              <div className="text-[var(--text-sm)] font-semibold">{selItem.label}</div>
              <div className="text-[var(--text-xs)] text-[var(--color-text-muted)]">
                {sel?.kind === 'zone' ? 'zona' : 'elemento del blocco'}
              </div>
              <div className="flex gap-[var(--space-2)]">
                <label className={`${LABEL} flex-1`}>
                  X (mm)
                  <input
                    type="number"
                    className={INPUT}
                    value={Math.round(selItem.x * 10) / 10}
                    onChange={(event) => {
                      const v = Number(event.target.value) || 0;
                      if (sel?.kind === 'zone') commitZone(sel.zoneId, { x_mm: v });
                      else if (sel?.kind === 'el' && selItem.ctx)
                        commitEl(sel.zoneId, sel.idx, selItem.ctx, {
                          x: v,
                          y: selItem.y,
                          w: selItem.w,
                          h: selItem.h,
                        });
                    }}
                  />
                </label>
                <label className={`${LABEL} flex-1`}>
                  Y (mm)
                  <input
                    type="number"
                    className={INPUT}
                    value={Math.round(selItem.y * 10) / 10}
                    onChange={(event) => {
                      const v = Number(event.target.value) || 0;
                      if (sel?.kind === 'zone') commitZone(sel.zoneId, { y_mm: v });
                      else if (sel?.kind === 'el' && selItem.ctx)
                        commitEl(sel.zoneId, sel.idx, selItem.ctx, {
                          x: selItem.x,
                          y: v,
                          w: selItem.w,
                          h: selItem.h,
                        });
                    }}
                  />
                </label>
              </div>
              {sel?.kind === 'el' ? (
                <>
                  <label className={LABEL}>
                    Dimensione font (pt)
                    <input
                      type="number"
                      className={INPUT}
                      value={intOvr[sel.zoneId]?.[sel.idx]?.font_size ?? ''}
                      placeholder="(originale)"
                      onChange={(event) => patchEl({ font_size: Number(event.target.value) || 0 })}
                    />
                  </label>
                  <div className={LABEL}>
                    Colore
                    <ColorField
                      value={intOvr[sel.zoneId]?.[sel.idx]?.color ?? '#000000'}
                      onChange={(hex) => patchEl({ color: hex })}
                    />
                  </div>
                </>
              ) : null}
              {selZone && TEXT_ZONES.includes(selZone.zone_type ?? selZone.type ?? '') ? (
                <label className={LABEL}>
                  Dimensione font (pt)
                  <input
                    type="number"
                    className={INPUT}
                    value={selZone.font_size}
                    onChange={(event) =>
                      commitZone(selZone.__key, { font_size: Number(event.target.value) || 0 })
                    }
                  />
                </label>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
