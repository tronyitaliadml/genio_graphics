// Color input that lets the user EITHER pick from the native swatch OR type a
// hex code (#rrggbb) directly — the original PDF Generator let you enter hex,
// so we keep that everywhere instead of a picker-only control.
import { INPUT } from './styles';

interface ColorFieldProps {
  value: string | undefined;
  onChange: (hex: string) => void;
  className?: string;
  title?: string;
}

function normalizeHex(raw: string): string {
  const s = raw.trim();
  if (s === '') return '';
  return s.startsWith('#') ? s : `#${s}`;
}

const HEX6 = /^#[0-9a-fA-F]{6}$/;

export function ColorField({ value, onChange, className, title }: ColorFieldProps) {
  const current = value && value.trim().length > 0 ? value.trim() : '';
  const swatch = HEX6.test(current) ? current : '#000000';
  return (
    <div className="inline-flex items-center gap-1" title={title}>
      <input
        type="color"
        aria-label="Selettore colore"
        className="h-7 w-7 shrink-0 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-transparent p-0"
        value={swatch}
        onChange={(event) => onChange(event.target.value)}
      />
      <input
        type="text"
        spellCheck={false}
        placeholder="#000000"
        className={className ?? `${INPUT} w-[84px] font-mono`}
        value={current}
        onChange={(event) => onChange(normalizeHex(event.target.value))}
      />
    </div>
  );
}
