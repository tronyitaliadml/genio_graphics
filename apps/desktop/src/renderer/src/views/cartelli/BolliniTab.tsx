import type { BollinoRecord } from '@open-codesign/cartelli-engine';
import { ImageUp, Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { basename, fileToBase64 } from './browser-io';
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, CARD, INPUT, LABEL, TAG_MUTED } from './styles';

interface BolliniTabProps {
  bollini: BollinoRecord[];
  onReload: () => Promise<void>;
}

interface BollinoForm {
  id: number | null;
  name: string;
  keywords: string;
  mode: string;
  imgW: string;
  imgH: string;
  imagePath: string;
}

function emptyForm(): BollinoForm {
  return {
    id: null,
    name: '',
    keywords: '',
    mode: 'replace',
    imgW: '20',
    imgH: '20',
    imagePath: '',
  };
}

function parseKeywords(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

function formFromRecord(record: BollinoRecord): BollinoForm {
  return {
    id: record.id,
    name: record.name,
    keywords: parseKeywords(record.keywords_json).join('\n'),
    mode: record.mode ?? 'replace',
    imgW: String(record.img_w_mm ?? 20),
    imgH: String(record.img_h_mm ?? 20),
    imagePath: record.image_path ?? '',
  };
}

export function BolliniTab({ bollini, onReload }: BolliniTabProps) {
  const [form, setForm] = useState<BollinoForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const api = window.codesign?.cartelli;

  function fail(err: unknown): void {
    setError(err instanceof Error ? err.message : String(err));
  }

  async function onUpload(file: File): Promise<void> {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await api.uploadImage(file.name, await fileToBase64(file));
      setForm((current) => ({ ...current, imagePath: uploaded.path }));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onSave(): Promise<void> {
    if (!api || form.name.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const keywords = form.keywords
        .split(/[\n,;]/)
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      await api.saveBollino({
        ...(form.id !== null ? { id: form.id } : {}),
        name: form.name.trim(),
        keywords_json: JSON.stringify(keywords),
        mode: form.mode,
        img_w_mm: Number(form.imgW) || 20,
        img_h_mm: Number(form.imgH) || 20,
        image_path: form.imagePath,
      });
      setForm(emptyForm());
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: number): Promise<void> {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteBollino(id);
      if (form.id === id) setForm(emptyForm());
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-[var(--space-3)] overflow-auto md:grid-cols-[minmax(0,1fr)_360px]">
      <div className={`${CARD} min-h-0 overflow-auto`}>
        <div className="mb-[var(--space-3)] flex items-center justify-between">
          <h2 className="text-[var(--text-sm)] font-semibold">Bollini ({bollini.length})</h2>
          <button type="button" className={BTN_GHOST} onClick={() => setForm(emptyForm())}>
            <Plus className="h-4 w-4" aria-hidden />
            Nuovo
          </button>
        </div>
        <ul className="flex flex-col gap-[var(--space-1)]">
          {bollini.map((bollino) => (
            <li
              key={bollino.id}
              className="flex items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-[var(--space-3)] py-[var(--space-2)] shadow-[var(--shadow-soft)]"
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => setForm(formFromRecord(bollino))}
              >
                <div className="truncate text-[var(--text-sm)] font-medium">{bollino.name}</div>
                <div className="truncate text-[var(--text-xs)] text-[var(--color-text-muted)]">
                  {parseKeywords(bollino.keywords_json).join(', ') || '—'} ·{' '}
                  {bollino.mode ?? 'replace'}
                </div>
              </button>
              <span className={TAG_MUTED}>{bollino.img_w_mm ?? 20}mm</span>
              <button
                type="button"
                className="text-[var(--color-text-muted)] hover:text-[var(--color-error)]"
                onClick={() => void onDelete(bollino.id)}
                aria-label={`Elimina ${bollino.name}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
          {bollini.length === 0 ? (
            <li className="px-[var(--space-1)] py-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-muted)]">
              Nessun bollino.
            </li>
          ) : null}
        </ul>
      </div>

      <div className={`${CARD} flex flex-col gap-[var(--space-3)] self-start`}>
        <h2 className="text-[var(--text-sm)] font-semibold">
          {form.id !== null ? 'Modifica bollino' : 'Nuovo bollino'}
        </h2>
        {error ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-error)]/30 px-[var(--space-2)] py-[var(--space-1)] text-[var(--text-xs)] text-[var(--color-error)]">
            {error}
          </div>
        ) : null}
        <label className={LABEL}>
          Nome
          <input
            className={INPUT}
            value={form.name}
            onChange={(event) => setForm((c) => ({ ...c, name: event.target.value }))}
          />
        </label>
        <label className={LABEL}>
          Keyword (una per riga)
          <textarea
            className={`${INPUT} h-24 py-[var(--space-2)]`}
            value={form.keywords}
            onChange={(event) => setForm((c) => ({ ...c, keywords: event.target.value }))}
          />
        </label>
        <div className="grid grid-cols-3 gap-[var(--space-2)]">
          <label className={LABEL}>
            Modalità
            <select
              className={INPUT}
              value={form.mode}
              onChange={(event) => setForm((c) => ({ ...c, mode: event.target.value }))}
            >
              <option value="replace">replace</option>
              <option value="alongside">alongside</option>
            </select>
          </label>
          <label className={LABEL}>
            Largh. mm
            <input
              className={INPUT}
              type="number"
              value={form.imgW}
              onChange={(event) => setForm((c) => ({ ...c, imgW: event.target.value }))}
            />
          </label>
          <label className={LABEL}>
            Alt. mm
            <input
              className={INPUT}
              type="number"
              value={form.imgH}
              onChange={(event) => setForm((c) => ({ ...c, imgH: event.target.value }))}
            />
          </label>
        </div>
        <div className="flex items-center gap-[var(--space-2)]">
          <label className={`${BTN_GHOST} cursor-pointer`}>
            <ImageUp className="h-4 w-4" aria-hidden />
            Immagine
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onUpload(file);
                event.target.value = '';
              }}
            />
          </label>
          <span
            className="truncate text-[var(--text-xs)] text-[var(--color-text-muted)]"
            title={form.imagePath}
          >
            {form.imagePath ? basename(form.imagePath) : 'nessuna'}
          </span>
        </div>
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={busy || form.name.trim().length === 0}
          onClick={() => void onSave()}
        >
          <Save className="h-4 w-4" aria-hidden />
          Salva
        </button>
        {form.id !== null ? (
          <button
            type="button"
            className={BTN_DANGER}
            disabled={busy}
            onClick={() => void onDelete(form.id ?? 0)}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            Elimina
          </button>
        ) : null}
      </div>
    </div>
  );
}
