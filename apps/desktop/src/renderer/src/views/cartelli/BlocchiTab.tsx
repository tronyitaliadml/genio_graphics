import type {
  BlockElement,
  PriceBlockRecord,
  RateBlockRecord,
  TemplateRecord,
  Zone,
} from '@open-codesign/cartelli-engine';
import { ImageUp, Plus, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockCanvas } from './BlockCanvas';
import { base64ToBytes, fileToBase64 } from './browser-io';
import { ColorField } from './ColorField';
import { PdfPreview } from './PdfPreview';
import {
  BTN_DANGER,
  BTN_GHOST,
  BTN_PRIMARY,
  GRID_TABLE,
  GRID_TD,
  GRID_TH,
  INPUT,
  RAIL,
  RAIL_ITEM,
} from './styles';

type BlockKind = 'price' | 'rate';

const PRICE_FIELDS = [
  'prezzo_iniziale',
  'prezzo_iniziale_int',
  'prezzo_iniziale_dec',
  'prezzo_scontato',
  'prezzo_scontato_int',
  'prezzo_scontato_dec',
  'sconto_valore',
  'sconto_valore_int',
  'sconto_valore_dec',
  'sconto_percentuale',
  'pezzi',
];
const RATE_FIELDS = [
  'rata_int',
  'rata_dec',
  'rata_full',
  'num_rate',
  'prezzo_scontato',
  'prezzo_scontato_int',
  'prezzo_scontato_dec',
];
const PRICE_VALUES: Record<string, string> = {
  prezzo_iniziale: '599,00',
  prezzo_iniziale_int: '599',
  prezzo_iniziale_dec: '00',
  prezzo_scontato: '419,00',
  prezzo_scontato_int: '419',
  prezzo_scontato_dec: '00',
  sconto_valore: '180,00',
  sconto_valore_int: '180',
  sconto_valore_dec: '00',
  sconto_percentuale: '42',
  pezzi: '3',
};
const RATE_VALUES: Record<string, string> = {
  rata_int: '34',
  rata_dec: '95',
  rata_full: '34,95',
  num_rate: '20',
  prezzo_scontato: '419,00',
  prezzo_scontato_int: '419',
  prezzo_scontato_dec: '00',
};

interface BlockForm {
  keyword: string;
  bg_w_mm: number;
  bg_h_mm: number;
  background_png_path: string;
  elements: BlockElement[];
}

function cloneBlockForm(form: BlockForm): BlockForm {
  return {
    ...form,
    elements: form.elements.map((element) => ({ ...element })),
  };
}

function newElement(): BlockElement {
  return {
    field: 'prezzo_scontato_int',
    static_text: '',
    x_mm: 10,
    y_mm: 10,
    w_mm: 60,
    h_mm: 30,
    font_size: 40,
    font_name: 'Helvetica',
    color: '#000000',
    align: 'left',
    bold: true,
    italic: false,
    stroke_width: 0,
    stroke_color: '#ffffff',
    shadow_enabled: false,
    shadow_dx: 1,
    shadow_dy: 1,
    shadow_blur: 2,
    shadow_color: '#000000',
    shadow_opacity: 0.35,
    z_index: 0,
  };
}

function buildPreview(
  kind: BlockKind,
  form: BlockForm,
): { template: TemplateRecord; article: Record<string, unknown> } {
  const ratio = (form.bg_w_mm || 100) / (form.bg_h_mm || 50);
  const w = 180;
  const h = Math.min(250, w / ratio);
  const zone: Zone = {
    zone_type: kind === 'price' ? 'price_block' : 'rate_block',
    x_mm: 15,
    y_mm: 15,
    w_mm: w,
    h_mm: h,
    pad_left: 0,
    pad_right: 0,
    pad_top: 0,
    pad_bottom: 0,
    font_size: 12,
    ...(kind === 'rate' ? { rate_keyword: form.keyword, rate_count: 20 } : {}),
  };
  const template: TemplateRecord = {
    id: 0,
    name: 'preview',
    page_width_mm: 210,
    page_height_mm: 297,
    background_color: '#FFFFFF',
    zones: [zone],
  };
  const article: Record<string, unknown> =
    kind === 'price'
      ? {
          blocco_prezzo: form.keyword,
          prezzo_iniziale: '599.00',
          prezzo_scontato: '419.00',
          pezzi: '3',
        }
      : { rata: 'x', prezzo_scontato: '419.00' };
  return { template, article };
}

interface BlocchiTabProps {
  priceBlocks: Record<string, PriceBlockRecord>;
  rateBlocks: Record<string, RateBlockRecord>;
  fontsAvailable: string[];
  onReload: () => Promise<void>;
}

export function BlocchiTab({ priceBlocks, rateBlocks, fontsAvailable, onReload }: BlocchiTabProps) {
  const [kind, setKind] = useState<BlockKind>('price');
  const [form, setForm] = useState<BlockForm | null>(null);
  const [selIdx, setSelIdx] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [bgDataUrl, setBgDataUrl] = useState<string | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const clipboardRef = useRef<BlockElement | null>(null);
  const historyRef = useRef<BlockForm[]>([]);
  const api = window.codesign?.cartelli;

  const blocks = kind === 'price' ? priceBlocks : rateBlocks;
  const fields = kind === 'price' ? PRICE_FIELDS : RATE_FIELDS;
  const values = kind === 'price' ? PRICE_VALUES : RATE_VALUES;
  const fontOptions = (() => {
    const set = new Set<string>(['Helvetica', ...fontsAvailable]);
    for (const el of form?.elements ?? []) if (el.font_name) set.add(el.font_name);
    return Array.from(set);
  })();

  function fail(err: unknown): void {
    setError(err instanceof Error ? err.message : String(err));
  }

  const pushHistory = useCallback((snapshot: BlockForm): void => {
    historyRef.current.push(cloneBlockForm(snapshot));
    if (historyRef.current.length > 50) historyRef.current.shift();
  }, []);

  function updateForm(mutator: (current: BlockForm) => BlockForm): void {
    setForm((current) => {
      if (!current) return current;
      pushHistory(current);
      return mutator(current);
    });
  }

  const undo = useCallback((): void => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    setForm(previous);
    setSelIdx((idx) => {
      if (idx === null) return null;
      return idx >= previous.elements.length ? null : idx;
    });
  }, []);

  // Load background PNG as a data URL via the asset-read IPC channel.
  useEffect(() => {
    const path = form?.background_png_path;
    if (!api || !path) {
      setBgDataUrl(null);
      return;
    }
    let cancelled = false;
    void api
      .readAsset(path)
      .then((result) => {
        if (!cancelled) setBgDataUrl(`data:image/png;base64,${result.bytesBase64}`);
      })
      .catch(() => {
        if (!cancelled) setBgDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, form?.background_png_path]);

  // Ctrl + wheel zoom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((z) => Math.min(4, Math.max(0.4, z * (event.deltaY < 0 ? 1.12 : 0.89))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Selected-element shortcuts: arrows (Shift ×5), Delete, Ctrl/Cmd C / V / D.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!form) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') {
          event.preventDefault();
          undo();
          return;
        }
        if (key === 'c' && selIdx !== null) {
          event.preventDefault();
          clipboardRef.current = form.elements[selIdx] ?? null;
          return;
        }
        if (key === 'v' || key === 'd') {
          const src =
            key === 'v'
              ? clipboardRef.current
              : selIdx !== null
                ? (form.elements[selIdx] ?? null)
                : null;
          if (!src) return;
          event.preventDefault();
          const copy: BlockElement = {
            ...src,
            x_mm: (Number(src.x_mm) || 0) + 3,
            y_mm: (Number(src.y_mm) || 0) + 3,
          };
          pushHistory(form);
          setForm({ ...form, elements: [...form.elements, copy] });
          setSelIdx(form.elements.length);
        }
        return;
      }
      if (selIdx === null) return;
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        pushHistory(form);
        setForm({ ...form, elements: form.elements.filter((_, j) => j !== selIdx) });
        setSelIdx(null);
        return;
      }
      const step = event.shiftKey ? 5 : 1;
      const delta: Record<string, [keyof BlockElement, number]> = {
        arrowleft: ['x_mm', -step],
        arrowright: ['x_mm', step],
        arrowup: ['y_mm', -step],
        arrowdown: ['y_mm', step],
      };
      const move = delta[key];
      if (!move) return;
      event.preventDefault();
      pushHistory(form);
      setForm({
        ...form,
        elements: form.elements.map((el, j) =>
          j === selIdx ? { ...el, [move[0]]: (Number(el[move[0]] ?? 0) || 0) + move[1] } : el,
        ),
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selIdx, form, pushHistory, undo]);

  function loadBlock(record: PriceBlockRecord | RateBlockRecord): void {
    setSelIdx(null);
    setBytes(null);
    setError(null);
    historyRef.current = [];
    let elements: BlockElement[] = [];
    try {
      const parsed = JSON.parse(record.elements_json ?? '[]');
      elements = Array.isArray(parsed) ? (parsed as BlockElement[]) : [];
    } catch {
      elements = [];
    }
    setForm({
      keyword: record.keyword,
      bg_w_mm: record.bg_w_mm ?? 100,
      bg_h_mm: record.bg_h_mm ?? 50,
      background_png_path: record.background_png_path ?? '',
      elements,
    });
  }

  function startNew(): void {
    setSelIdx(null);
    setBytes(null);
    setError(null);
    historyRef.current = [];
    setForm({
      keyword: '',
      bg_w_mm: 150,
      bg_h_mm: 100,
      background_png_path: '',
      elements: [newElement()],
    });
  }

  function setField<K extends keyof BlockForm>(key: K, value: BlockForm[K]): void {
    updateForm((current) => ({ ...current, [key]: value }));
  }
  function patchElement(index: number, patch: Partial<BlockElement>): void {
    updateForm((current) => ({
      ...current,
      elements: current.elements.map((el, j) => (j === index ? { ...el, ...patch } : el)),
    }));
  }

  function deleteElement(index: number): void {
    updateForm((current) => ({
      ...current,
      elements: current.elements.filter((_, j) => j !== index),
    }));
    setSelIdx((idx) => {
      if (idx === null) return null;
      if (idx === index) return null;
      return idx > index ? idx - 1 : idx;
    });
  }

  function addElement(): void {
    updateForm((current) => ({ ...current, elements: [...current.elements, newElement()] }));
    setSelIdx((idx) => idx ?? null);
  }

  async function persist(silent: boolean): Promise<boolean> {
    if (!api || !form || form.keyword.trim().length === 0) {
      if (!silent) setError('Keyword obbligatoria');
      return false;
    }
    const block = {
      keyword: form.keyword.trim(),
      background_png_path: form.background_png_path,
      bg_w_mm: form.bg_w_mm,
      bg_h_mm: form.bg_h_mm,
      elements_json: JSON.stringify(form.elements),
    };
    if (kind === 'price') await api.savePriceBlock(block);
    else await api.saveRateBlock(block);
    return true;
  }

  async function onSave(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      if (await persist(false)) await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onPreview(): Promise<void> {
    if (!api || !form) return;
    setBusy(true);
    setError(null);
    try {
      if (!(await persist(false))) return;
      const { template, article } = buildPreview(kind, form);
      const result = await api.generate(template, article);
      setBytes(base64ToBytes(result.pdfBase64));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(): Promise<void> {
    if (!api || !form || form.keyword.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      if (kind === 'price') await api.deletePriceBlock(form.keyword);
      else await api.deleteRateBlock(form.keyword);
      setForm(null);
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onUploadBg(file: File): Promise<void> {
    if (!api) return;
    try {
      const uploaded = await api.uploadImage(file.name, await fileToBase64(file));
      setField('background_png_path', uploaded.path);
    } catch (err) {
      fail(err);
    }
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)_300px] gap-[var(--space-2)] overflow-hidden">
      <div
        className={`${RAIL} flex flex-col gap-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--color-border)]`}
      >
        <div className="flex gap-[var(--space-1)]">
          <button
            type="button"
            className={kind === 'price' ? BTN_PRIMARY : BTN_GHOST}
            onClick={() => {
              setKind('price');
              setForm(null);
            }}
          >
            Prezzo
          </button>
          <button
            type="button"
            className={kind === 'rate' ? BTN_PRIMARY : BTN_GHOST}
            onClick={() => {
              setKind('rate');
              setForm(null);
            }}
          >
            Rata
          </button>
        </div>
        <button type="button" className={BTN_GHOST} onClick={startNew}>
          <Plus className="h-4 w-4" aria-hidden />
          Nuovo blocco
        </button>
        {Object.values(blocks).map((record) => (
          <button
            type="button"
            key={record.keyword}
            onClick={() => loadBlock(record)}
            className={`${RAIL_ITEM} ${
              form?.keyword === record.keyword
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                : ''
            }`}
          >
            <div className="truncate text-[var(--text-sm)] font-medium">{record.keyword}</div>
            <div className="text-[var(--text-xs)] text-[var(--color-text-muted)]">
              {record.bg_w_mm ?? 100}×{record.bg_h_mm ?? 50}mm
            </div>
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-col gap-[var(--space-2)] overflow-hidden">
        {!form ? (
          <div className="flex flex-1 items-center justify-center text-[var(--text-sm)] text-[var(--color-text-muted)]">
            Seleziona o crea un blocco.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-[var(--space-2)]">
              <label className="flex flex-col gap-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
                Keyword
                <input
                  className={`${INPUT} w-44`}
                  value={form.keyword}
                  onChange={(event) => setField('keyword', event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
                bg W mm
                <input
                  type="number"
                  className={`${INPUT} w-20`}
                  value={form.bg_w_mm}
                  onChange={(event) => setField('bg_w_mm', Number(event.target.value) || 0)}
                />
              </label>
              <label className="flex flex-col gap-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
                bg H mm
                <input
                  type="number"
                  className={`${INPUT} w-20`}
                  value={form.bg_h_mm}
                  onChange={(event) => setField('bg_h_mm', Number(event.target.value) || 0)}
                />
              </label>
              <label className={`${BTN_GHOST} cursor-pointer`}>
                <ImageUp className="h-4 w-4" aria-hidden />
                PNG sfondo
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void onUploadBg(file);
                    event.target.value = '';
                  }}
                />
              </label>
              <div className="ml-auto flex items-center gap-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
                <button
                  type="button"
                  className={BTN_GHOST}
                  onClick={() => setZoom((z) => Math.max(0.4, z * 0.89))}
                >
                  −
                </button>
                <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className={BTN_GHOST}
                  onClick={() => setZoom((z) => Math.min(4, z * 1.12))}
                >
                  +
                </button>
                <button type="button" className={BTN_GHOST} onClick={() => setZoom(1)}>
                  Adatta
                </button>
              </div>
            </div>

            {error ? (
              <div className="rounded-[var(--radius-sm)] border border-[var(--color-error)]/30 px-[var(--space-2)] py-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-error)]">
                {error}
              </div>
            ) : null}

            <div
              ref={scrollRef}
              className="flex min-h-0 flex-1 items-start justify-center overflow-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-[var(--space-3)]"
            >
              <BlockCanvas
                bgW={form.bg_w_mm}
                bgH={form.bg_h_mm}
                bgUrl={bgDataUrl}
                elements={form.elements}
                values={values}
                selectedIdx={selIdx}
                onSelect={setSelIdx}
                onChange={patchElement}
                zoom={zoom}
              />
            </div>

            {selIdx !== null && form.elements[selIdx] ? (
              <ElementProperties
                element={form.elements[selIdx]}
                fonts={fontOptions}
                onPatch={(patch) => patchElement(selIdx, patch)}
              />
            ) : null}

            <div className="max-h-[34%] overflow-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-soft)]">
              <table className={GRID_TABLE}>
                <thead>
                  <tr>
                    {['campo', 'x', 'y', 'w', 'h', 'pt', 'colore', 'allin.', 'B', ''].map(
                      (head) => (
                        <th key={head} className={GRID_TH}>
                          {head}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {form.elements.map((el, index) => (
                    <tr
                      key={index}
                      onClick={() => setSelIdx(index)}
                      className={selIdx === index ? 'bg-[var(--color-accent-soft)]' : ''}
                    >
                      <td className={GRID_TD}>
                        <div className="flex items-center gap-1">
                          <select
                            className={`${INPUT} h-7 w-32`}
                            value={el.field ?? ''}
                            onChange={(event) => patchElement(index, { field: event.target.value })}
                          >
                            {fields.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                            <option value="">(testo fisso)</option>
                          </select>
                          {(el.field ?? '') === '' ? (
                            <input
                              className={`${INPUT} h-7 w-28`}
                              placeholder="testo fisso…"
                              value={el.static_text ?? ''}
                              onChange={(event) =>
                                patchElement(index, { static_text: event.target.value })
                              }
                            />
                          ) : null}
                        </div>
                      </td>
                      {(['x_mm', 'y_mm', 'w_mm', 'h_mm', 'font_size'] as const).map((prop) => (
                        <td key={prop} className={GRID_TD}>
                          <input
                            type="number"
                            className={`${INPUT} h-7 w-14`}
                            value={Number(el[prop] ?? 0)}
                            onChange={(event) =>
                              patchElement(index, { [prop]: Number(event.target.value) || 0 })
                            }
                          />
                        </td>
                      ))}
                      <td className={GRID_TD}>
                        <div className="px-1">
                          <ColorField
                            value={el.color ?? '#000000'}
                            onChange={(hex) => patchElement(index, { color: hex })}
                          />
                        </div>
                      </td>
                      <td className={GRID_TD}>
                        <select
                          className={`${INPUT} h-7 w-16`}
                          value={el.align ?? 'left'}
                          onChange={(event) =>
                            patchElement(index, {
                              align: event.target.value as 'left' | 'center' | 'right',
                            })
                          }
                        >
                          <option value="left">left</option>
                          <option value="center">center</option>
                          <option value="right">right</option>
                        </select>
                      </td>
                      <td className={`${GRID_TD} text-center`}>
                        <input
                          type="checkbox"
                          checked={Boolean(el.bold)}
                          onChange={(event) => patchElement(index, { bold: event.target.checked })}
                        />
                      </td>
                      <td className={GRID_TD}>
                        <button
                          type="button"
                          className="text-[var(--color-text-muted)] hover:text-[var(--color-error)]"
                          onClick={() => deleteElement(index)}
                          aria-label="Elimina elemento"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap gap-[var(--space-2)] p-[var(--space-2)]">
                <button type="button" className={BTN_GHOST} onClick={addElement}>
                  <Plus className="h-4 w-4" aria-hidden />
                  Elemento
                </button>
                <button
                  type="button"
                  className={BTN_GHOST}
                  disabled={busy}
                  onClick={() => void onPreview()}
                >
                  {busy ? '…' : 'Anteprima PDF'}
                </button>
                <button
                  type="button"
                  className={BTN_PRIMARY}
                  disabled={busy}
                  onClick={() => void onSave()}
                >
                  <Save className="h-4 w-4" aria-hidden />
                  Salva blocco
                </button>
                <button
                  type="button"
                  className={BTN_DANGER}
                  disabled={busy}
                  onClick={() => void onDelete()}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Elimina
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex min-h-0 items-start justify-center overflow-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-[var(--space-2)]">
        {bytes ? (
          <PdfPreview bytes={bytes} width={280} />
        ) : (
          <div className="px-[var(--space-3)] py-[var(--space-4)] text-center text-[var(--text-xs)] text-[var(--color-text-muted)]">
            Lavora sul canvas. «Anteprima PDF» mostra il risultato esatto.
          </div>
        )}
      </div>
    </div>
  );
}

const FIELD_LABEL =
  'flex items-center gap-1.5 text-[var(--text-xs)] text-[var(--color-text-muted)]';
const NUM = `${INPUT} h-7 w-16`;

interface ElementPropertiesProps {
  element: BlockElement;
  fonts: string[];
  onPatch: (patch: Partial<BlockElement>) => void;
}

function ElementProperties({ element, fonts, onPatch }: ElementPropertiesProps) {
  return (
    <div className="flex flex-wrap items-end gap-x-[var(--space-3)] gap-y-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)] shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-[var(--space-2)] border-r border-[var(--color-border)] pr-[var(--space-3)]">
        <label className={FIELD_LABEL}>
          Font
          <select
            className={`${INPUT} h-7 w-36`}
            value={element.font_name ?? 'Helvetica'}
            onChange={(event) => onPatch({ font_name: event.target.value })}
          >
            {fonts.map((font) => (
              <option key={font} value={font}>
                {font}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD_LABEL}>
          Corpo
          <input
            type="number"
            className={NUM}
            value={Number(element.font_size ?? 14)}
            onChange={(event) => onPatch({ font_size: Number(event.target.value) || 0 })}
          />
        </label>
        <label className={`${FIELD_LABEL} cursor-pointer`}>
          <input
            type="checkbox"
            checked={Boolean(element.bold)}
            onChange={(event) => onPatch({ bold: event.target.checked })}
          />
          <span className="font-bold">B</span>
        </label>
        <label className={`${FIELD_LABEL} cursor-pointer`}>
          <input
            type="checkbox"
            checked={Boolean(element.italic)}
            onChange={(event) => onPatch({ italic: event.target.checked })}
          />
          <span className="italic">I</span>
        </label>
        <div className={FIELD_LABEL}>
          Colore
          <ColorField
            value={element.color ?? '#000000'}
            onChange={(hex) => onPatch({ color: hex })}
          />
        </div>
      </div>

      <div className="flex items-center gap-[var(--space-2)] border-r border-[var(--color-border)] pr-[var(--space-3)]">
        <span className="text-[var(--text-xs)] font-semibold uppercase tracking-[.04em] text-[var(--color-text-muted)]">
          Traccia
        </span>
        <label className={FIELD_LABEL}>
          Spessore
          <input
            type="number"
            step="0.5"
            className={NUM}
            value={Number(element.stroke_width ?? 0)}
            onChange={(event) => onPatch({ stroke_width: Number(event.target.value) || 0 })}
          />
        </label>
        <div className={FIELD_LABEL}>
          Colore
          <ColorField
            value={element.stroke_color ?? '#ffffff'}
            onChange={(hex) => onPatch({ stroke_color: hex })}
          />
        </div>
      </div>

      <div className="flex items-center gap-[var(--space-2)]">
        <label className={`${FIELD_LABEL} cursor-pointer`}>
          <input
            type="checkbox"
            checked={Boolean(element.shadow_enabled)}
            onChange={(event) => onPatch({ shadow_enabled: event.target.checked })}
          />
          <span className="font-semibold uppercase tracking-[.04em]">Ombra</span>
        </label>
        {element.shadow_enabled ? (
          <>
            <label className={FIELD_LABEL}>
              X
              <input
                type="number"
                step="0.5"
                className={NUM}
                value={Number(element.shadow_dx ?? 1)}
                onChange={(event) => onPatch({ shadow_dx: Number(event.target.value) || 0 })}
              />
            </label>
            <label className={FIELD_LABEL}>
              Y
              <input
                type="number"
                step="0.5"
                className={NUM}
                value={Number(element.shadow_dy ?? 1)}
                onChange={(event) => onPatch({ shadow_dy: Number(event.target.value) || 0 })}
              />
            </label>
            <label className={FIELD_LABEL}>
              Sfocatura
              <input
                type="number"
                step="0.5"
                className={NUM}
                value={Number(element.shadow_blur ?? 2)}
                onChange={(event) => onPatch({ shadow_blur: Number(event.target.value) || 0 })}
              />
            </label>
            <label className={FIELD_LABEL}>
              Intensità
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                className={NUM}
                value={Number(element.shadow_opacity ?? 0.35)}
                onChange={(event) => onPatch({ shadow_opacity: Number(event.target.value) || 0 })}
              />
            </label>
            <div className={FIELD_LABEL}>
              Colore
              <ColorField
                value={element.shadow_color ?? '#000000'}
                onChange={(hex) => onPatch({ shadow_color: hex })}
              />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
