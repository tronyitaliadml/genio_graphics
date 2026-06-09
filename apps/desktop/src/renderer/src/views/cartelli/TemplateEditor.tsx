import type { Article, TemplateRecord } from '@open-codesign/cartelli-engine';
import { Eye, FilePlus2, Minus, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cartelliErrorMessage } from '../../store/slices/cartelli';
import {
  articleLabel,
  blankTemplate,
  buildTemplatePreviewRecord,
  buildTemplateSavePayload,
  cloneTemplateForEditor,
  duplicateZone,
  type EditorTemplate,
  type EditorZone,
  guideFromSettings,
  makeZone,
  selectInitialTemplate,
  updateZone,
  ZONE_TYPES,
  zoneMetaFor,
} from './editor-utils';
import { PdfPreview } from './PdfPreview';
import { CANVAS_GRID, EDITOR_TOOLBAR, INPUT, RAIL, RAIL_HEAD, RAIL_ITEM } from './styles';
import { TemplateCanvas } from './TemplateCanvas';
import { TemplateProperties } from './TemplateProperties';

const BASE_SCALE = 1.9;
const FALLBACK_ARTICLE: Article = {
  codice_prodotto: 'ANTEPRIMA',
  titolo: 'Articolo anteprima',
  prezzo: '9,99',
};

const iconButtonClass =
  'inline-flex h-[26px] w-[30px] items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-50';
const commandButtonClass =
  'inline-flex h-[26px] items-center gap-[7px] rounded-[var(--radius-md)] px-2.5 text-[12px] font-semibold text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] disabled:cursor-default disabled:opacity-50';

function bytesFromBase64(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function cloneZones(zones: EditorZone[]): EditorZone[] {
  return zones.map((zone) => ({ ...zone }));
}

interface TemplateEditorProps {
  templates: TemplateRecord[];
  previewArticles: Article[];
  settings: Record<string, string>;
  onReload: () => Promise<void>;
}

export function TemplateEditor({
  templates,
  previewArticles,
  settings,
  onReload,
}: TemplateEditorProps) {
  const [draft, setDraft] = useState<EditorTemplate>(() => selectInitialTemplate(templates));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'properties' | 'preview'>('properties');
  const [articleIndex, setArticleIndex] = useState(0);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const historyRef = useRef<EditorZone[][]>([]);
  const clipboardRef = useRef<EditorZone | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Memoized so it keeps a stable reference: otherwise a fresh array every render
  // would make generatePreview (and its auto-refresh effect) re-run continuously.
  const articles = useMemo(
    () => (previewArticles.length > 0 ? previewArticles : [FALLBACK_ARTICLE]),
    [previewArticles],
  );
  const selectedZone = useMemo(
    () => draft.zones.find((zone) => zone.id === selectedId) ?? null,
    [draft.zones, selectedId],
  );
  const guide = useMemo(() => guideFromSettings(settings), [settings]);

  useEffect(() => {
    if (templates.length > 0 && draft.id === null && !dirty) {
      setDraft(selectInitialTemplate(templates));
      setSelectedId(null);
    }
  }, [templates, draft.id, dirty]);

  const snapshot = useCallback((zones: EditorZone[]) => {
    historyRef.current.push(cloneZones(zones));
    if (historyRef.current.length > 50) historyRef.current.shift();
  }, []);

  const mutateDraft = useCallback((updater: (current: EditorTemplate) => EditorTemplate) => {
    setDraft((current) => updater(current));
    setDirty(true);
    setPreviewBytes(null);
    setMessage(null);
    setError(null);
  }, []);

  const loadTemplate = useCallback(
    (id: string) => {
      const template = templates.find((item) => item.id === Number(id));
      if (!template) return;
      setDraft(cloneTemplateForEditor(template));
      setSelectedId(null);
      setPreviewBytes(null);
      setDirty(false);
      setMessage(null);
      setError(null);
      historyRef.current = [];
    },
    [templates],
  );

  const updateSelectedZone = useCallback(
    (id: string, patch: Partial<EditorZone>) => {
      snapshot(draft.zones);
      mutateDraft((current) => ({ ...current, zones: updateZone(current.zones, id, patch) }));
    },
    [draft.zones, mutateDraft, snapshot],
  );

  const addZone = useCallback(
    (type: string) => {
      snapshot(draft.zones);
      const zone = makeZone(type, draft.zones.length);
      mutateDraft((current) => ({ ...current, zones: [...current.zones, zone] }));
      setSelectedId(zone.id);
      setRightTab('properties');
    },
    [draft.zones, mutateDraft, snapshot],
  );

  const deleteZone = useCallback(
    (id: string) => {
      snapshot(draft.zones);
      mutateDraft((current) => ({
        ...current,
        zones: current.zones.filter((zone) => zone.id !== id),
      }));
      setSelectedId(null);
    },
    [draft.zones, mutateDraft, snapshot],
  );

  const duplicateSelectedZone = useCallback(
    (id: string) => {
      const zone = draft.zones.find((item) => item.id === id);
      if (!zone) return;
      snapshot(draft.zones);
      const duplicated = duplicateZone(zone);
      mutateDraft((current) => ({ ...current, zones: [...current.zones, duplicated] }));
      setSelectedId(duplicated.id);
    },
    [draft.zones, mutateDraft, snapshot],
  );

  const undo = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    setDraft((current) => ({ ...current, zones: previous }));
    setSelectedId(null);
    setDirty(true);
    setPreviewBytes(null);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const active = document.activeElement?.tagName;
      if (active === 'INPUT' || active === 'TEXTAREA' || active === 'SELECT') return;
      const key = event.key.toLowerCase();

      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault();
        undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'c') {
        if (selectedZone) clipboardRef.current = { ...selectedZone };
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'v') {
        if (!clipboardRef.current) return;
        event.preventDefault();
        snapshot(draft.zones);
        const duplicated = duplicateZone(clipboardRef.current);
        mutateDraft((current) => ({ ...current, zones: [...current.zones, duplicated] }));
        setSelectedId(duplicated.id);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'd') {
        if (!selectedZone) return;
        event.preventDefault();
        duplicateSelectedZone(selectedZone.id);
        return;
      }
      if (!selectedZone) return;
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        deleteZone(selectedZone.id);
        return;
      }
      const step = event.shiftKey ? 10 : 1;
      const patch =
        key === 'arrowleft'
          ? { x_mm: selectedZone.x_mm - step }
          : key === 'arrowright'
            ? { x_mm: selectedZone.x_mm + step }
            : key === 'arrowup'
              ? { y_mm: selectedZone.y_mm - step }
              : key === 'arrowdown'
                ? { y_mm: selectedZone.y_mm + step }
                : null;
      if (patch) {
        event.preventDefault();
        updateSelectedZone(selectedZone.id, patch);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deleteZone,
    draft.zones,
    duplicateSelectedZone,
    mutateDraft,
    selectedZone,
    snapshot,
    undo,
    updateSelectedZone,
  ]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    function onWheel(event: WheelEvent): void {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((current) => Math.min(5, Math.max(0.3, current * (event.deltaY < 0 ? 1.12 : 0.89))));
    }
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const generatePreview = useCallback(async () => {
    const api = window.codesign?.cartelli;
    if (!api) {
      setError('API Cartelli non disponibile');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const article = articles[Math.min(articleIndex, articles.length - 1)] ?? FALLBACK_ARTICLE;
      const result = await api.generate(buildTemplatePreviewRecord(draft), article);
      setPreviewBytes(bytesFromBase64(result.pdfBase64));
    } catch (previewError) {
      setError(cartelliErrorMessage(previewError));
    } finally {
      setBusy(false);
    }
  }, [articleIndex, articles, draft]);

  useEffect(() => {
    if (rightTab !== 'preview') return;
    const timer = window.setTimeout(() => {
      void generatePreview();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [generatePreview, rightTab]);

  async function saveTemplate(): Promise<void> {
    const api = window.codesign?.cartelli;
    if (!api) {
      setError('API Cartelli non disponibile');
      return;
    }
    if (draft.name.trim().length === 0) {
      setError('Dai un nome al template');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.saveTemplate(buildTemplateSavePayload(draft));
      setDraft((current) => ({ ...current, id: result.id, name: current.name.trim() }));
      setDirty(false);
      setMessage('Template salvato');
      await onReload();
    } catch (saveError) {
      const nextError = cartelliErrorMessage(saveError);
      setError(nextError);
      if (nextError === 'modificato da altro utente, ricarico') await onReload();
    } finally {
      setBusy(false);
    }
  }

  async function deleteTemplate(): Promise<void> {
    const api = window.codesign?.cartelli;
    if (!api || draft.id === null) return;
    if (!window.confirm(`Eliminare il template "${draft.name}"?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteTemplate(draft.id);
      setDraft(blankTemplate());
      setSelectedId(null);
      setDirty(false);
      setMessage('Template eliminato');
      await onReload();
    } catch (deleteError) {
      setError(cartelliErrorMessage(deleteError));
    } finally {
      setBusy(false);
    }
  }

  function newTemplate(): void {
    setDraft(blankTemplate());
    setSelectedId(null);
    setPreviewBytes(null);
    setDirty(false);
    setMessage(null);
    setError(null);
    historyRef.current = [];
  }

  return (
    <section className="flex min-h-0 flex-1 overflow-hidden">
      <aside className={`${RAIL} w-[188px] shrink-0`}>
        <div className={RAIL_HEAD}>
          <span className="min-w-0 truncate">Zone - template "{draft.name || 'Nuovo'}"</span>
          <span className="font-mono">{draft.zones.length}</span>
        </div>
        <div className="px-2 pb-2">
          <select
            value={draft.id ?? ''}
            onChange={(event) => loadTemplate(event.currentTarget.value)}
            className={INPUT}
          >
            {!templates.some((template) => template.id === draft.id) ? (
              <option value="">Nuovo</option>
            ) : null}
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-px overflow-auto px-2">
          {draft.zones.map((zone, index) => (
            <button
              key={zone.id}
              type="button"
              onClick={() => {
                setSelectedId(zone.id);
                setRightTab('properties');
              }}
              className={`${RAIL_ITEM} ${
                selectedId === zone.id
                  ? 'bg-[var(--color-accent-soft)] font-semibold text-[var(--color-accent)]'
                  : ''
              }`}
            >
              <span
                className={`h-[11px] w-[11px] shrink-0 rounded-[3px] ${
                  selectedId === zone.id
                    ? 'bg-[var(--color-accent)]'
                    : 'bg-[var(--color-text-muted)]'
                }`}
              />
              <span className="min-w-0 flex-1 truncate">{zoneMetaFor(zone.zone_type).label}</span>
              <span className="font-mono text-[10.5px] text-[var(--color-text-muted)]">
                {index + 1}
              </span>
            </button>
          ))}
        </div>
        <div className={`${RAIL_HEAD} border-t border-[var(--color-border)]`}>
          <span>Aggiungi zona</span>
        </div>
        <div className="grid max-h-44 gap-px overflow-auto px-2 pb-2">
          {Object.entries(ZONE_TYPES).map(([type, meta]) => (
            <button key={type} type="button" onClick={() => addZone(type)} className={RAIL_ITEM}>
              <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]" aria-hidden />
              <span className="truncate">{meta.label}</span>
            </button>
          ))}
        </div>
      </aside>

      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_268px]">
        <div ref={scrollRef} className={CANVAS_GRID}>
          <div className={EDITOR_TOOLBAR}>
            <button
              type="button"
              onClick={() => setZoom((current) => Math.max(0.3, current * 0.89))}
              className={iconButtonClass}
              aria-label="Riduci zoom"
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <span className="min-w-[46px] px-2 text-center font-mono text-[11.5px] tabular-nums text-[var(--color-text-secondary)]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((current) => Math.min(5, current * 1.12))}
              className={iconButtonClass}
              aria-label="Aumenta zoom"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
            <span className="mx-0.5 h-[18px] w-px bg-[var(--color-border)]" />
            <button type="button" onClick={() => setZoom(1)} className={commandButtonClass}>
              Adatta
            </button>
            <span className="mx-0.5 h-[18px] w-px bg-[var(--color-border)]" />
            <button
              type="button"
              onClick={() => void generatePreview()}
              disabled={busy}
              className="inline-flex h-[26px] items-center gap-[7px] rounded-[var(--radius-md)] border border-transparent bg-[var(--color-accent)] px-2.5 text-[12px] font-semibold text-[var(--color-text-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-60"
            >
              {busy ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
              Anteprima PDF
            </button>
          </div>

          <div className="flex min-w-max justify-center p-16 pt-24">
            <TemplateCanvas
              template={draft}
              scale={BASE_SCALE * zoom}
              selectedId={selectedId}
              guide={guide}
              onSelect={setSelectedId}
              onZoneChange={updateSelectedZone}
            />
          </div>
        </div>

        <aside className="grid min-h-0 grid-rows-[auto_1fr] border-l border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="grid grid-cols-2 border-b border-[var(--color-border)]">
            <button
              type="button"
              onClick={() => setRightTab('properties')}
              className={
                rightTab === 'properties'
                  ? 'h-10 bg-[var(--color-accent-tint)] text-[var(--color-text-primary)] text-[var(--text-sm)] font-medium'
                  : 'h-10 text-[var(--color-text-muted)] text-[var(--text-sm)] font-medium hover:bg-[var(--color-surface-hover)]'
              }
            >
              Proprieta
            </button>
            <button
              type="button"
              onClick={() => setRightTab('preview')}
              className={
                rightTab === 'preview'
                  ? 'h-10 bg-[var(--color-accent-tint)] text-[var(--color-text-primary)] text-[var(--text-sm)] font-medium'
                  : 'h-10 text-[var(--color-text-muted)] text-[var(--text-sm)] font-medium hover:bg-[var(--color-surface-hover)]'
              }
            >
              Anteprima
            </button>
          </div>

          {rightTab === 'properties' ? (
            <TemplateProperties
              zone={selectedZone}
              onChange={updateSelectedZone}
              onDelete={deleteZone}
              onDuplicate={duplicateSelectedZone}
            />
          ) : (
            <div className="grid min-h-0 grid-rows-[auto_auto_1fr] gap-3 p-3">
              <div className="flex gap-2">
                <select
                  value={articleIndex}
                  onChange={(event) => setArticleIndex(Number(event.currentTarget.value))}
                  className={`${INPUT} min-w-0 flex-1`}
                >
                  {articles.map((article, index) => (
                    <option key={index} value={index}>
                      {articleLabel(article, index)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void generatePreview()}
                  disabled={busy}
                  className={iconButtonClass}
                  aria-label="Aggiorna anteprima"
                >
                  {busy ? (
                    <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden />
                  )}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={draft.name}
                  placeholder="Nome template"
                  onChange={(event) =>
                    mutateDraft((current) => ({ ...current, name: event.currentTarget.value }))
                  }
                  className={`${INPUT} col-span-3`}
                />
                <button type="button" onClick={newTemplate} className={commandButtonClass}>
                  <FilePlus2 className="h-4 w-4" aria-hidden />
                  Nuovo
                </button>
                <button
                  type="button"
                  onClick={() => void saveTemplate()}
                  disabled={busy}
                  className={commandButtonClass}
                >
                  <Save className="h-4 w-4" aria-hidden />
                  Salva
                </button>
                <button
                  type="button"
                  onClick={() => void deleteTemplate()}
                  disabled={busy || draft.id === null}
                  className={commandButtonClass}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Elimina
                </button>
              </div>
              {dirty || message || error ? (
                <div className="text-[var(--text-xs)] text-[var(--color-text-muted)]">
                  {dirty ? <span>Modifiche non salvate. </span> : null}
                  {message ? <span className="text-[var(--color-success)]">{message}</span> : null}
                  {error ? <span className="text-[var(--color-error)]">{error}</span> : null}
                </div>
              ) : null}
              <div className="min-h-0 overflow-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3">
                <PdfPreview bytes={previewBytes} width={260} />
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
