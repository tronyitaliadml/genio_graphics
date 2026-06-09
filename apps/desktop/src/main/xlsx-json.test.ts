import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { xlsxFileToJsonWorkbook } from './xlsx-json';

async function writeWorkbook(filePath: string): Promise<void> {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheets><sheet name="Offerte" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
  );
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>codice</t></si>
  <si><t>titolo</t></si>
  <si><t>prezzo</t></si>
  <si><t>PET001</t></si>
  <si><t>Crocchette Adult</t></si>
</sst>`,
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>3</v></c>
      <c r="B2" t="s"><v>4</v></c>
      <c r="C2"><v>19.90</v></c>
    </row>
  </sheetData>
</worksheet>`,
  );
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });
  await writeFile(filePath, bytes);
}

describe('xlsxFileToJsonWorkbook', () => {
  it('converts worksheet headers and rows into JSON objects', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'codesign-xlsx-json-'));
    const filePath = path.join(root, 'promo.xlsx');
    await writeWorkbook(filePath);

    const workbook = await xlsxFileToJsonWorkbook({
      absPath: filePath,
      relPath: 'references/promo.xlsx',
      generatedAt: '2026-06-03T10:00:00.000Z',
    });

    expect(workbook).toEqual({
      schemaVersion: 1,
      sourceFile: 'references/promo.xlsx',
      generatedAt: '2026-06-03T10:00:00.000Z',
      sheets: [
        {
          name: 'Offerte',
          columns: ['codice', 'titolo', 'prezzo'],
          rows: [
            {
              _rowNumber: 2,
              codice: 'PET001',
              titolo: 'Crocchette Adult',
              prezzo: '19.90',
            },
          ],
        },
      ],
    });
  });
});
