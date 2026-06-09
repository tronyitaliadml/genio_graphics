import { readFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

export const REQUIRED_COLUMNS = ['codice_prodotto'] as const;
export const OPTIONAL_COLUMNS = [
  'titolo',
  'codici_metropolis',
  'descrizione',
  'bullet_point',
  'flash',
  'prezzo_iniziale',
  'prezzo_scontato',
  'pezzi',
  'blocco_prezzo',
  'layout',
  'rata',
  'data',
] as const;

export type ImportRow = Record<string, string>;

export interface ClassifiedColumns {
  known: string[];
  unknown: string[];
}

const XML_ENTITY_REPLACEMENTS = new Map([
  ['amp', '&'],
  ['apos', "'"],
  ['gt', '>'],
  ['lt', '<'],
  ['quot', '"'],
]);

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (match, name: string) => XML_ENTITY_REPLACEMENTS.get(name) ?? match);
}

function xmlTextContent(value: string): string {
  return decodeXmlEntities(value.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function localElementContents(xml: string, localName: string): string[] {
  const re = new RegExp(
    `<(?:[A-Za-z0-9_.-]+:)?${localName}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_.-]+:)?${localName}>`,
    'gi',
  );
  const out: string[] = [];
  for (const match of xml.matchAll(re)) {
    const content = match[1];
    if (content !== undefined) out.push(content);
  }
  return out;
}

function attrValue(attrs: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(attrs);
  const value = match?.[1] ?? match?.[2];
  return value === undefined ? null : decodeXmlEntities(value);
}

async function readZipText(zip: JSZip, name: string): Promise<string | null> {
  const file = zip.file(name);
  if (file === null) return null;
  return file.async('string');
}

function parseSharedStrings(sharedStringsXml: string | null): string[] {
  if (sharedStringsXml === null) return [];
  const items = localElementContents(sharedStringsXml, 'si');
  if (items.length === 0) return localElementContents(sharedStringsXml, 't').map(xmlTextContent);
  return items.map((item) => localElementContents(item, 't').map(xmlTextContent).join(''));
}

interface WorkbookSheet {
  name: string;
  relId: string;
}

function parseWorkbookSheets(workbookXml: string | null): WorkbookSheet[] {
  if (workbookXml === null) return [];
  const sheets: WorkbookSheet[] = [];
  const re = /<sheet\b([^>]*)\/?>/gi;
  for (const match of workbookXml.matchAll(re)) {
    const attrs = match[1] ?? '';
    const relId = attrValue(attrs, 'r:id') ?? attrValue(attrs, 'id');
    if (relId === null) continue;
    sheets.push({
      name: attrValue(attrs, 'name') ?? '',
      relId,
    });
  }
  return sheets;
}

function parseWorkbookRelationships(relsXml: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (relsXml === null) return out;
  const re = /<Relationship\b([^>]*)\/?>/gi;
  for (const match of relsXml.matchAll(re)) {
    const attrs = match[1] ?? '';
    const id = attrValue(attrs, 'Id');
    const target = attrValue(attrs, 'Target');
    if (id !== null && target !== null) out.set(id, target);
  }
  return out;
}

function resolveWorkbookTarget(target: string): string {
  const normalized = target.replace(/\\/g, '/').replace(/^\/+/u, '');
  if (normalized.startsWith('xl/')) return path.posix.normalize(normalized);
  return path.posix.normalize(`xl/${normalized}`);
}

function firstWorksheetPath(workbookXml: string | null, relsXml: string | null): string | null {
  const firstSheet = parseWorkbookSheets(workbookXml)[0];
  if (firstSheet === undefined) return null;
  const target = parseWorkbookRelationships(relsXml).get(firstSheet.relId);
  return target === undefined ? null : resolveWorkbookTarget(target);
}

const BUILTIN_DATE_NUM_FORMAT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51,
  52, 53, 54, 55, 56, 57, 58,
]);

function dateFormatCode(formatCode: string): boolean {
  const cleaned = formatCode
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*]/g, '')
    .toLowerCase();
  return /(^|[^a-z])(?:d{1,4}|m{1,5}|y{2,4})([^a-z]|$)/u.test(cleaned);
}

function parseCustomDateFormats(stylesXml: string | null): Set<number> {
  const out = new Set<number>();
  if (stylesXml === null) return out;
  const re = /<numFmt\b([^>]*)\/?>/gi;
  for (const match of stylesXml.matchAll(re)) {
    const attrs = match[1] ?? '';
    const id = attrValue(attrs, 'numFmtId');
    const formatCode = attrValue(attrs, 'formatCode');
    if (id !== null && formatCode !== null && dateFormatCode(formatCode)) {
      out.add(Number.parseInt(id, 10));
    }
  }
  return out;
}

function parseDateStyleIndexes(stylesXml: string | null): Set<number> {
  const out = new Set<number>();
  if (stylesXml === null) return out;
  const customDateFormats = parseCustomDateFormats(stylesXml);
  const cellXfs = localElementContents(stylesXml, 'cellXfs')[0] ?? '';
  const re = /<xf\b([^>]*)\/?>/gi;
  let index = 0;
  for (const match of cellXfs.matchAll(re)) {
    const attrs = match[1] ?? '';
    const idText = attrValue(attrs, 'numFmtId');
    const id = idText === null ? Number.NaN : Number.parseInt(idText, 10);
    if (BUILTIN_DATE_NUM_FORMAT_IDS.has(id) || customDateFormats.has(id)) out.add(index);
    index += 1;
  }
  return out;
}

function columnIndexFromRef(cellRef: string | null): number | null {
  if (cellRef === null) return null;
  const letters = /^[A-Za-z]+/u.exec(cellRef)?.[0];
  if (letters === undefined) return null;
  let index = 0;
  for (const char of letters.toUpperCase()) {
    index = index * 26 + (char.charCodeAt(0) - 64);
  }
  return index - 1;
}

function formatExcelDateSerial(value: string): string {
  const serial = Number(value);
  if (!Number.isFinite(serial)) return value;
  const wholeDays = Math.floor(serial);
  const utcMs = Date.UTC(1899, 11, 30) + wholeDays * 86_400_000;
  const date = new Date(utcMs);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const year = String(date.getUTCFullYear());
  return `${day}/${month}/${year}`;
}

// Excel stores some numbers with floating-point noise (e.g. 599.9500000000000
// from a formula). Plain numbers with 5+ decimal places get collapsed back to a
// clean value; integers, codes and short decimals are left untouched.
function cleanFloatNoise(value: string): string {
  if (!/^-?\d+\.\d{5,}$/.test(value)) return value;
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return String(Math.round(n * 1e6) / 1e6);
}

function cellValue(
  attrs: string,
  body: string,
  sharedStrings: readonly string[],
  dateStyleIndexes: ReadonlySet<number>,
): string {
  const type = attrValue(attrs, 't');
  const valueText = localElementContents(body, 'v')[0];
  if (type === 's' && valueText !== undefined) {
    return (
      sharedStrings[Number.parseInt(xmlTextContent(valueText), 10)] ?? xmlTextContent(valueText)
    );
  }
  if (type === 'inlineStr') return localElementContents(body, 't').map(xmlTextContent).join('');
  if (valueText !== undefined) {
    const value = xmlTextContent(valueText);
    const styleIndex = Number.parseInt(attrValue(attrs, 's') ?? '', 10);
    if ((type === null || type === 'n') && dateStyleIndexes.has(styleIndex)) {
      return formatExcelDateSerial(value);
    }
    return cleanFloatNoise(value);
  }
  return localElementContents(body, 't').map(xmlTextContent).join('');
}

function normalizeHeader(value: string, index: number, used: Set<string>): string {
  const base = value.trim() || `column_${index + 1}`;
  let candidate = base;
  for (let suffix = 2; used.has(candidate); suffix += 1) {
    candidate = `${base}_${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

function normalizeRow(row: Record<string, unknown>): ImportRow {
  const out: ImportRow = {};
  for (const [key, value] of Object.entries(row))
    out[key.trim()] = value == null ? '' : String(value);
  return out;
}

function parseDelimited(text: string, delimiter: ',' | '\t'): ImportRow[] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '"') {
      if (quoted && next === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char ?? '';
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
  const header = rows[0]?.map((cell) => cell.trim()) ?? [];
  return rows.slice(1).map((cells) => {
    const out: ImportRow = {};
    header.forEach((key, index) => {
      out[key] = cells[index] ?? '';
    });
    return out;
  });
}

function worksheetRows(
  xml: string,
  sharedStrings: readonly string[],
  dateStyleIndexes: ReadonlySet<number>,
): string[][] {
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/gi;
  const rows: string[][] = [];
  for (const rowMatch of xml.matchAll(rowRe)) {
    const rowXml = rowMatch[1] ?? '';
    const cells: string[] = [];
    // Match BOTH a full cell (<c ...>...</c>) AND an empty self-closing cell (<c .../>).
    // Empty self-closing cells must still advance the sequential index, otherwise rows
    // without an explicit `r` ref shift later columns left (e.g. an empty bullet/flash
    // pushes the price into the bullet column).
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi;
    let sequentialIndex = 0;
    for (const cellMatch of rowXml.matchAll(cellRe)) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const refIndex = columnIndexFromRef(attrValue(attrs, 'r'));
      const columnIndex = refIndex ?? sequentialIndex;
      cells[columnIndex] = cellValue(attrs, body, sharedStrings, dateStyleIndexes);
      sequentialIndex = columnIndex + 1;
    }
    if (cells.some((cell) => cell !== undefined && cell.trim().length > 0)) rows.push(cells);
  }
  return rows;
}

async function importXlsx(filePath: string): Promise<ImportRow[]> {
  const bytes = await readFile(filePath);
  const zip = await JSZip.loadAsync(bytes);
  const [workbookXml, workbookRelsXml, sharedStringsXml, stylesXml] = await Promise.all([
    readZipText(zip, 'xl/workbook.xml'),
    readZipText(zip, 'xl/_rels/workbook.xml.rels'),
    readZipText(zip, 'xl/sharedStrings.xml'),
    readZipText(zip, 'xl/styles.xml'),
  ]);
  const sheetPath = firstWorksheetPath(workbookXml, workbookRelsXml);
  if (sheetPath === null) return [];
  const sheetXml = await readZipText(zip, sheetPath);
  if (sheetXml === null) return [];
  const sharedStrings = parseSharedStrings(sharedStringsXml);
  const dateStyleIndexes = parseDateStyleIndexes(stylesXml);
  const rows = worksheetRows(sheetXml, sharedStrings, dateStyleIndexes);
  const used = new Set<string>();
  const headers = (rows[0] ?? []).map((cell, index) => normalizeHeader(cell, index, used));
  return rows.slice(1).map((cells) => {
    const out: ImportRow = {};
    headers.forEach((header, index) => {
      out[header] = cells[index] ?? '';
    });
    return normalizeRow(out);
  });
}

export async function importRows(filePath: string): Promise<ImportRow[]> {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const text = await readFile(filePath, 'utf-8');
    return parseDelimited(text, lower.endsWith('.tsv') ? '\t' : ',').map(normalizeRow);
  }
  if (lower.endsWith('.xlsx')) return importXlsx(filePath);
  throw new Error(`Unsupported import file extension: ${path.extname(filePath) || filePath}`);
}

export function classifyColumns(headers: readonly string[]): ClassifiedColumns {
  const known = new Set<string>([...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS]);
  const isMulti = (header: string) =>
    /_\d+$/u.test(header) && known.has(header.replace(/_\d+$/u, ''));
  return {
    known: headers.filter((header) => known.has(header) || isMulti(header)),
    unknown: headers.filter((header) => !known.has(header) && !isMulti(header)),
  };
}
