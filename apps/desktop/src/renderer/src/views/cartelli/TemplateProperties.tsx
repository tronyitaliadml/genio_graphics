import { Copy, Trash2 } from 'lucide-react';
import type { ChangeEvent } from 'react';
import type { EditorZone, ImageFitValue, TextAlign } from './editor-utils';
import { IMAGE_ZONE_TYPES, TEXT_ZONE_TYPES, zoneMetaFor } from './editor-utils';

const inputClass =
  'h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]';
const labelClass = 'block text-[var(--text-xs)] font-medium text-[var(--color-text-muted)]';

function numericValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

interface NumberFieldProps {
  label: string;
  value: unknown;
  step?: number;
  min?: number;
  onChange: (value: number) => void;
}

function NumberField({ label, value, step = 0.1, min, onChange }: NumberFieldProps) {
  return (
    <label className="grid gap-[var(--space-1)]">
      <span className={labelClass}>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        value={numericValue(value)}
        onChange={(event) => onChange(Number(event.currentTarget.value) || 0)}
        className={inputClass}
      />
    </label>
  );
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

function SelectField<T extends string>({ label, value, options, onChange }: SelectFieldProps<T>) {
  return (
    <label className="grid gap-[var(--space-1)]">
      <span className={labelClass}>{label}</span>
      <select
        value={value}
        onChange={(event: ChangeEvent<HTMLSelectElement>) =>
          onChange(event.currentTarget.value as T)
        }
        className={inputClass}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface TemplatePropertiesProps {
  zone: EditorZone | null;
  onChange: (id: string, patch: Partial<EditorZone>) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
}

export function TemplateProperties({
  zone,
  onChange,
  onDelete,
  onDuplicate,
}: TemplatePropertiesProps) {
  if (!zone) {
    return (
      <div className="flex h-full items-center justify-center px-[var(--space-5)] text-center text-[var(--text-sm)] text-[var(--color-text-muted)]">
        Seleziona una zona.
      </div>
    );
  }

  const meta = zoneMetaFor(zone.zone_type);
  const isText = TEXT_ZONE_TYPES.has(zone.zone_type);
  const isImage = IMAGE_ZONE_TYPES.has(zone.zone_type);
  const set = (patch: Partial<EditorZone>) => onChange(zone.id, patch);

  return (
    <div className="codesign-scroll-area h-full overflow-auto p-[var(--space-4)]">
      <div className="mb-[var(--space-4)] flex items-start justify-between gap-[var(--space-3)]">
        <div className="min-w-0">
          <h3 className="truncate text-[var(--text-sm)] font-semibold">{meta.label}</h3>
          <div className="mt-[var(--space-1)] truncate text-[var(--text-xs)] text-[var(--color-text-muted)]">
            {zone.id}
          </div>
        </div>
        <div className="flex shrink-0 gap-[var(--space-1)]">
          <button
            type="button"
            onClick={() => onDuplicate(zone.id)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
            title="Duplica"
            aria-label="Duplica zona"
          >
            <Copy className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onDelete(zone.id)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-error)] hover:bg-[var(--color-error)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
            title="Elimina"
            aria-label="Elimina zona"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="grid gap-[var(--space-4)]">
        <section className="grid gap-[var(--space-2)]">
          <h4 className="text-[var(--text-xs)] font-semibold uppercase text-[var(--color-text-muted)]">
            Geometria
          </h4>
          <div className="grid grid-cols-2 gap-[var(--space-2)]">
            <NumberField label="X" value={zone.x_mm} onChange={(value) => set({ x_mm: value })} />
            <NumberField label="Y" value={zone.y_mm} onChange={(value) => set({ y_mm: value })} />
            <NumberField
              label="Larghezza"
              value={zone.w_mm}
              min={2}
              onChange={(value) => set({ w_mm: Math.max(2, value) })}
            />
            <NumberField
              label="Altezza"
              value={zone.h_mm}
              min={2}
              onChange={(value) => set({ h_mm: Math.max(2, value) })}
            />
          </div>
        </section>

        <section className="grid gap-[var(--space-2)]">
          <h4 className="text-[var(--text-xs)] font-semibold uppercase text-[var(--color-text-muted)]">
            Contenuto
          </h4>
          <NumberField
            label="Indice prodotto"
            value={zone.product_index}
            min={1}
            step={1}
            onChange={(value) => set({ product_index: Math.max(1, Math.round(value)) })}
          />
          {isText ? (
            <>
              <NumberField
                label="Font"
                value={zone.font_size}
                min={1}
                step={1}
                onChange={(value) => set({ font_size: Math.max(1, Math.round(value)) })}
              />
              <SelectField<TextAlign>
                label="Allineamento"
                value={zone.text_align ?? 'left'}
                options={[
                  { value: 'left', label: 'Sinistra' },
                  { value: 'center', label: 'Centro' },
                  { value: 'right', label: 'Destra' },
                ]}
                onChange={(value) => set({ text_align: value })}
              />
              <label className="grid gap-[var(--space-1)]">
                <span className={labelClass}>Colore testo</span>
                <input
                  type="color"
                  value={zone.text_color || '#000000'}
                  onChange={(event) => set({ text_color: event.currentTarget.value })}
                  className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
                />
              </label>
              <label className="flex items-center gap-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
                <input
                  type="checkbox"
                  checked={zone.font_bold === true}
                  onChange={(event) => set({ font_bold: event.currentTarget.checked })}
                />
                <span>Grassetto</span>
              </label>
              {zone.zone_type === 'text_free' ? (
                <label className="grid gap-[var(--space-1)]">
                  <span className={labelClass}>Testo</span>
                  <textarea
                    value={zone.static_text ?? ''}
                    onChange={(event) => set({ static_text: event.currentTarget.value })}
                    className="min-h-20 w-full resize-none rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-2)] py-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
                  />
                </label>
              ) : null}
            </>
          ) : null}
          {isImage ? (
            <>
              <label className="grid gap-[var(--space-1)]">
                <span className={labelClass}>Path immagine</span>
                <input
                  value={zone.image_path ?? ''}
                  onChange={(event) => set({ image_path: event.currentTarget.value })}
                  className={inputClass}
                />
              </label>
              <SelectField<ImageFitValue>
                label="Adattamento"
                value={zone.image_fit ?? 'contain'}
                options={[
                  { value: 'contain', label: 'Contieni' },
                  { value: 'cover', label: 'Riempi' },
                  { value: 'stretch', label: 'Distorci' },
                ]}
                onChange={(value) => set({ image_fit: value })}
              />
            </>
          ) : null}
        </section>

        <section className="grid gap-[var(--space-2)]">
          <h4 className="text-[var(--text-xs)] font-semibold uppercase text-[var(--color-text-muted)]">
            Aspetto
          </h4>
          <div className="grid grid-cols-2 gap-[var(--space-2)]">
            <NumberField
              label="Bordo"
              value={zone.border_width}
              step={0.5}
              min={0}
              onChange={(value) => set({ border_width: Math.max(0, value) })}
            />
            <NumberField
              label="Opacita"
              value={zone.bg_opacity ?? 1}
              step={0.05}
              min={0}
              onChange={(value) => set({ bg_opacity: Math.min(1, Math.max(0, value)) })}
            />
          </div>
          <div className="grid grid-cols-2 gap-[var(--space-2)]">
            <label className="grid gap-[var(--space-1)]">
              <span className={labelClass}>Sfondo</span>
              <input
                type="color"
                value={zone.bg_color || '#FFFFFF'}
                onChange={(event) => set({ bg_color: event.currentTarget.value })}
                className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
              />
            </label>
            <label className="grid gap-[var(--space-1)]">
              <span className={labelClass}>Bordo colore</span>
              <input
                type="color"
                value={zone.border_color || '#000000'}
                onChange={(event) => set({ border_color: event.currentTarget.value })}
                className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] p-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]"
              />
            </label>
          </div>
          <div className="grid grid-cols-4 gap-[var(--space-2)]">
            <NumberField
              label="Top"
              value={zone.pad_top}
              onChange={(value) => set({ pad_top: value })}
            />
            <NumberField
              label="Bottom"
              value={zone.pad_bottom}
              onChange={(value) => set({ pad_bottom: value })}
            />
            <NumberField
              label="Left"
              value={zone.pad_left}
              onChange={(value) => set({ pad_left: value })}
            />
            <NumberField
              label="Right"
              value={zone.pad_right}
              onChange={(value) => set({ pad_right: value })}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
