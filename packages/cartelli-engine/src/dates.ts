// Date formatting helpers — faithful port of core date_utils.

const MONTHS_IT = [
  '',
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];
const MONTHS_IT_SHORT = [
  '',
  'gen.',
  'feb.',
  'mar.',
  'apr.',
  'mag.',
  'giu.',
  'lug.',
  'ago.',
  'set.',
  'ott.',
  'nov.',
  'dic.',
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseDateValue(value: unknown): Date {
  if (value == null || ['', 'nan', 'none'].includes(String(value).trim().toLowerCase())) {
    return new Date();
  }
  const t = String(value).trim();
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)))
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if ((m = t.match(/^(\d{2})-(\d{2})-(\d{4})$/)))
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if ((m = t.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)))
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)))
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export function formatDateValue(value: unknown, key?: string): string {
  const dt = parseDateValue(value);
  const d = dt.getDate();
  const mo = dt.getMonth() + 1;
  const y = dt.getFullYear();
  switch (key || 'dd/mm/yyyy') {
    case 'mm/dd/yyyy':
      return `${pad2(mo)}/${pad2(d)}/${y}`;
    case 'dd-mm-yyyy':
      return `${pad2(d)}-${pad2(mo)}-${y}`;
    case 'dd.mm.yyyy':
      return `${pad2(d)}.${pad2(mo)}.${y}`;
    case 'dd mon.':
      return `${pad2(d)} ${MONTHS_IT_SHORT[mo]}`;
    case 'dd mese yyyy':
      return `${pad2(d)} ${MONTHS_IT[mo]} ${y}`;
    case 'dd mese':
      return `${pad2(d)} ${MONTHS_IT[mo]}`;
    case 'yyyy-mm-dd':
      return `${y}-${pad2(mo)}-${pad2(d)}`;
    default:
      return `${pad2(d)}/${pad2(mo)}/${y}`;
  }
}

export function applyDateCase(text: string, key?: string): string {
  const k = (key || 'normal').trim().toLowerCase();
  if (k === 'uppercase') return text.toUpperCase();
  if (k === 'lowercase') return text.toLowerCase();
  return text;
}
