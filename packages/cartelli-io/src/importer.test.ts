import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { classifyColumns, importRows } from './importer';

async function writeMinimalXlsx(filePath: string): Promise<void> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
  );
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  );
  zip.file(
    'xl/sharedStrings.xml',
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>codice_prodotto</t></si><si><t>titolo</t></si><si><t>LG-WM1234</t></si><si><t>Lavatrice LG</t></si></sst>',
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row></sheetData></worksheet>',
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  await writeFile(filePath, bytes);
}

async function writeXlsxWithRelationshipFirstSheetAndDate(filePath: string): Promise<void> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  );
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Import" sheetId="2" r:id="rId2"/><sheet name="Ignored" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
  );
  zip.file(
    'xl/styles.xml',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>',
  );
  zip.file(
    'xl/sharedStrings.xml',
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>codice_prodotto</t></si><si><t>data</t></si><si><t>titolo</t></si><si><t>SHEET2</t></si><si><t>Prodotto giusto</t></si><si><t>SHEET1</t></si><si><t>Prodotto sbagliato</t></si></sst>',
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>5</v></c><c r="B2" t="s"><v>6</v></c></row></sheetData></worksheet>',
  );
  zip.file(
    'xl/worksheets/sheet2.xml',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>45292</v></c><c r="C2" t="s"><v>4</v></c></row></sheetData></worksheet>',
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  await writeFile(filePath, bytes);
}

async function writeXlsxWithEmptyMiddleCells(filePath: string): Promise<void> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
  );
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  );
  zip.file(
    'xl/sharedStrings.xml',
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>codice_prodotto</t></si><si><t>bullet_point</t></si><si><t>flash</t></si><si><t>prezzo_iniziale</t></si><si><t>LG-1</t></si><si><t>12,90</t></si></sst>',
  );
  // Data row has NO `r` refs and uses self-closing empty cells for bullet_point + flash.
  // The price must stay in prezzo_iniziale, not shift into bullet_point.
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c t="s"><v>4</v></c><c/><c/><c t="s"><v>5</v></c></row></sheetData></worksheet>',
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  await writeFile(filePath, bytes);
}

async function writeXlsxWithFloatNoise(filePath: string): Promise<void> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
  );
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  );
  zip.file(
    'xl/sharedStrings.xml',
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>codice_prodotto</t></si><si><t>prezzo_iniziale</t></si><si><t>LG-NOISE</t></si></sst>',
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>599.9500000000000</v></c></row></sheetData></worksheet>',
  );
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  await writeFile(filePath, bytes);
}

describe('importRows', () => {
  it('imports CSV rows as strings with trimmed headers', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'cartelli-import-'));
    const filePath = path.join(root, 'import.csv');
    await writeFile(
      filePath,
      ' codice_prodotto ,titolo,prezzo_iniziale\nLG-WM1234,"Lavatrice, LG","1.700"\n',
      'utf-8',
    );

    await expect(importRows(filePath)).resolves.toEqual([
      { codice_prodotto: 'LG-WM1234', titolo: 'Lavatrice, LG', prezzo_iniziale: '1.700' },
    ]);
  });

  it('imports the first XLSX worksheet', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'cartelli-import-'));
    const filePath = path.join(root, 'import.xlsx');
    await writeMinimalXlsx(filePath);

    await expect(importRows(filePath)).resolves.toEqual([
      { codice_prodotto: 'LG-WM1234', titolo: 'Lavatrice LG' },
    ]);
  });

  it('keeps empty middle cells aligned (price does not shift into bullets)', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'cartelli-import-'));
    const filePath = path.join(root, 'import.xlsx');
    await writeXlsxWithEmptyMiddleCells(filePath);

    await expect(importRows(filePath)).resolves.toEqual([
      { codice_prodotto: 'LG-1', bullet_point: '', flash: '', prezzo_iniziale: '12,90' },
    ]);
  });

  it('strips floating-point noise from numeric cells (599.9500000000000 -> 599.95)', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'cartelli-import-'));
    const filePath = path.join(root, 'import.xlsx');
    await writeXlsxWithFloatNoise(filePath);

    await expect(importRows(filePath)).resolves.toEqual([
      { codice_prodotto: 'LG-NOISE', prezzo_iniziale: '599.95' },
    ]);
  });

  it('resolves the first workbook sheet through relationships and formats Excel dates', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'cartelli-import-'));
    const filePath = path.join(root, 'import.xlsx');
    await writeXlsxWithRelationshipFirstSheetAndDate(filePath);

    await expect(importRows(filePath)).resolves.toEqual([
      { codice_prodotto: 'SHEET2', data: '01/01/2024', titolo: 'Prodotto giusto' },
    ]);
  });
});

describe('classifyColumns', () => {
  it('separates known, multi-product, and unknown columns', () => {
    expect(classifyColumns(['codice_prodotto', 'titolo_2', 'foo'])).toEqual({
      known: ['codice_prodotto', 'titolo_2'],
      unknown: ['foo'],
    });
  });
});
