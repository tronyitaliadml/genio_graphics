import { readFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

export interface XlsxJsonRow {
  _rowNumber: number;
  [key: string]: string | number;
}

export interface XlsxJsonSheet {
  name: string;
  columns: string[];
  rows: XlsxJsonRow[];
}

export interface XlsxJsonWorkbook {
  schemaVersion: 1;
  sourceFile: string;
  generatedAt: string;
  sheets: XlsxJsonSheet[];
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

function parseSheetNames(workbookXml: string | null): string[] {
  if (workbookXml === null) return [];
  const out: string[] = [];
  const re = /<sheet\b([^>]*)\/?>/gi;
  for (const match of workbookXml.matchAll(re)) {
    const attrs = match[1];
    if (attrs === undefined) continue;
    const name = attrValue(attrs, 'name');
    if (name !== null && name.trim().length > 0) out.push(name.trim());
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

function rowNumberFromAttrs(attrs: string, fallback: number): number {
  const ref = attrValue(attrs, 'r');
  if (ref === null) return fallback;
  const numberText = /\d+/u.exec(ref)?.[0];
  if (numberText === undefined) return fallback;
  const parsed = Number.parseInt(numberText, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function cellValue(attrs: string, body: string, sharedStrings: readonly string[]): string {
  const type = attrValue(attrs, 't');
  const valueText = localElementContents(body, 'v')[0];
  if (type === 's' && valueText !== undefined) {
    return (
      sharedStrings[Number.parseInt(xmlTextContent(valueText), 10)] ?? xmlTextContent(valueText)
    );
  }
  if (type === 'inlineStr') return localElementContents(body, 't').map(xmlTextContent).join('');
  if (type === 'b' && valueText !== undefined)
    return xmlTextContent(valueText) === '1' ? 'true' : 'false';
  if (valueText !== undefined) return xmlTextContent(valueText);
  return localElementContents(body, 't').map(xmlTextContent).join('');
}

function sanitizeColumnName(value: string, index: number, used: Set<string>): string {
  const normalized = value
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/^[-_]+|[-_]+$/g, '');
  const base = normalized.length > 0 ? normalized : `column_${index + 1}`;
  let candidate = base;
  for (let suffix = 2; used.has(candidate); suffix += 1) {
    candidate = `${base}_${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

function parseWorksheetRows(
  xml: string,
  sharedStrings: readonly string[],
): Array<{ rowNumber: number; cells: string[] }> {
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/gi;
  const rows: Array<{ rowNumber: number; cells: string[] }> = [];
  let rowIndex = 0;
  for (const rowMatch of xml.matchAll(rowRe)) {
    rowIndex += 1;
    const rowAttrs = rowMatch[1] ?? rowMatch[3] ?? '';
    const row = rowMatch[2] ?? '';
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let sequentialIndex = 0;
    for (const cellMatch of row.matchAll(cellRe)) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const refIndex = columnIndexFromRef(attrValue(attrs, 'r'));
      const columnIndex = refIndex ?? sequentialIndex;
      cells[columnIndex] = cellValue(attrs, body, sharedStrings);
      sequentialIndex = columnIndex + 1;
    }
    if (cells.some((cell) => cell !== undefined && cell.trim().length > 0)) {
      rows.push({ rowNumber: rowNumberFromAttrs(rowAttrs, rowIndex), cells });
    }
  }
  return rows;
}

function sheetNumber(name: string): number {
  const match = /sheet(\d+)\.xml$/u.exec(name);
  return match?.[1] === undefined ? Number.MAX_SAFE_INTEGER : Number.parseInt(match[1], 10);
}

function worksheetToJsonSheet(input: {
  name: string;
  xml: string;
  sharedStrings: readonly string[];
}): XlsxJsonSheet | null {
  const rows = parseWorksheetRows(input.xml, input.sharedStrings);
  if (rows.length === 0) return null;
  const header = rows[0]?.cells ?? [];
  const used = new Set<string>();
  const maxColumns = Math.max(...rows.map((row) => row.cells.length), header.length);
  const columns = Array.from({ length: maxColumns }, (_unused, index) =>
    sanitizeColumnName(header[index] ?? '', index, used),
  );
  const dataRows = rows.slice(1).map((row) => {
    const out: XlsxJsonRow = { _rowNumber: row.rowNumber };
    columns.forEach((column, index) => {
      const value = row.cells[index]?.trim() ?? '';
      if (value.length > 0) out[column] = value;
    });
    return out;
  });
  return { name: input.name, columns, rows: dataRows };
}

export async function xlsxFileToJsonWorkbook(input: {
  absPath: string;
  relPath: string;
  generatedAt?: string;
}): Promise<XlsxJsonWorkbook> {
  const bytes = await readFile(input.absPath);
  const zip = await JSZip.loadAsync(bytes);
  const [workbookXml, sharedStringsXml] = await Promise.all([
    readZipText(zip, 'xl/workbook.xml'),
    readZipText(zip, 'xl/sharedStrings.xml'),
  ]);
  const sheetNames = parseSheetNames(workbookXml);
  const sharedStrings = parseSharedStrings(sharedStringsXml);
  const worksheetNames = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/u.test(name))
    .sort((a, b) => sheetNumber(a) - sheetNumber(b));
  const sheets: XlsxJsonSheet[] = [];
  for (const [index, name] of worksheetNames.entries()) {
    const xml = await readZipText(zip, name);
    if (xml === null) continue;
    const sheet = worksheetToJsonSheet({
      name: sheetNames[index] ?? path.basename(name, '.xml'),
      xml,
      sharedStrings,
    });
    if (sheet !== null) sheets.push(sheet);
  }
  return {
    schemaVersion: 1,
    sourceFile: input.relPath,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    sheets,
  };
}
