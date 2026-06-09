// Pure numeric / price / geometry helpers — faithful port of core/pdf_generator.py.
// Kept free of pdf-lib so the fidelity-critical logic is unit-testable in isolation.

export type ImageFit = 'contain' | 'cover' | 'stretch';

export function clamp01(v: unknown, def = 1): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : def;
}

// Normalizes a number handling the Italian format (dot = thousands, comma = decimals)
// and the English one (dot = decimals). E.g. "1.700"->1700, "1.700,50"->1700.5,
// "419.00"->419, "1.7"->1.7.
export function normalizeNum(v: unknown): number {
  if (v == null) return Number.NaN;
  let s = String(v).replace(/[€\s]/g, '').trim();
  if (!s || ['nan', 'none'].includes(s.toLowerCase())) return Number.NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (hasDot) {
    const dots = (s.match(/\./g) || []).length;
    const decLen = s.length - s.lastIndexOf('.') - 1;
    if (dots > 1 || decLen === 3) s = s.replace(/\./g, '');
  }
  return Number.parseFloat(s);
}

export function splitPrice(v: unknown): [string, string] {
  if (v == null) return ['', ''];
  const val = normalizeNum(v);
  if (Number.isNaN(val)) return [String(v), ''];
  const ints = Math.trunc(val);
  const dec = Math.round(Math.abs(val - ints) * 100);
  return dec === 0 ? [String(ints), ''] : [String(ints), String(dec).padStart(2, '0')];
}

export function parsePriceDecimal(v: unknown): number | null {
  if (v == null) return null;
  const n = normalizeNum(v);
  return Number.isFinite(n) ? n : null;
}

export function formatPriceDecimal(v: number | null): string {
  return v == null ? '' : v.toFixed(2).replace('.', ',');
}

// Round to whole cents so float subtraction noise (e.g. 9.90 - 7.49 = 2.4099999996)
// never leaks into displayed/derived discount values.
export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function discountValue(i: unknown, f: unknown): number | null {
  const a = parsePriceDecimal(i);
  const b = parsePriceDecimal(f);
  if (a == null || b == null) return null;
  const diff = roundCents(a - b);
  return diff > 0 ? diff : 0;
}

// Display cleanup for a full price string: strips only float-noise (4+ trailing
// decimal digits, e.g. "8.490000000000001"). Clean prices ("12,90", "419"), and
// Italian thousands ("1.700", exactly 3 digits) are preserved as typed.
export function cleanPriceText(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(/[€\s]/g, '')
    .trim();
  if (s === '') return '';
  const decimals = s.match(/[.,](\d+)$/)?.[1]?.length ?? 0;
  if (decimals < 4) return s;
  const n = normalizeNum(s);
  return Number.isNaN(n) ? s : formatPriceDecimal(roundCents(n));
}

export function discountPercentFloor(i: unknown, f: unknown): string {
  const diff = discountValue(i, f);
  const f2 = parsePriceDecimal(f);
  if (diff == null || f2 == null || f2 <= 0) return '';
  return String(Math.trunc((Math.floor((diff / f2) * 100) / 100) * 100));
}

export function piecesNumber(v: unknown): string {
  const m = String(v ?? '').match(/\d+/);
  return m ? m[0] : '';
}

export function fitImageInRect(
  iw: number,
  ih: number,
  rw: number,
  rh: number,
  fit: ImageFit = 'contain',
): [number, number, number, number] {
  const ir = iw / ih;
  const rr = rw / rh;
  if (fit === 'contain') {
    let w: number;
    let h: number;
    if (ir > rr) {
      w = rw;
      h = rw / ir;
    } else {
      h = rh;
      w = rh * ir;
    }
    return [(rw - w) / 2, (rh - h) / 2, w, h];
  }
  if (fit === 'cover') {
    let w: number;
    let h: number;
    if (ir > rr) {
      h = rh;
      w = rh * ir;
    } else {
      w = rw;
      h = rw / ir;
    }
    return [(rw - w) / 2, (rh - h) / 2, w, h];
  }
  return [0, 0, rw, rh];
}
