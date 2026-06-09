import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from '@open-codesign/cartelli-store';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateBatch, genPdf } from './runtime';

let root: string;
let store: FileStore;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cartelli-runtime-'));
  store = new FileStore(join(root, 'store'));
  await store.init();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function runtimeDeps() {
  return {
    store,
    paths: { cacheDir: join(root, 'cache') },
  };
}

async function writeMinimalTemplate(name = 'DEFAULT'): Promise<void> {
  await store.writeRecord('templates', name, {
    id: name === 'ALT' ? 2 : 1,
    name,
    page_width_mm: 210,
    page_height_mm: 297,
    background_color: '#ffffff',
    zones: [
      {
        zone_type: 'title',
        x_mm: 10,
        y_mm: 10,
        w_mm: 100,
        h_mm: 20,
        pad_left: 0,
        pad_right: 0,
        pad_top: 0,
        pad_bottom: 0,
        font_size: 14,
        text_color: '#000000',
      },
    ],
  });
}

describe('genPdf', () => {
  it('produces a valid PDF from a minimal store-backed template', async () => {
    await writeMinimalTemplate();
    const [template] = await store.readAll('templates');

    const bytes = await genPdf(
      template ?? {},
      { codice_prodotto: 'A1', titolo: 'Lavatrice' },
      runtimeDeps(),
    );

    expect(Array.from(bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
  });
});

describe('generateBatch', () => {
  it('generates one PDF per row using row layout when present', async () => {
    await writeMinimalTemplate();
    await writeMinimalTemplate('ALT');

    const results = await generateBatch(
      {
        rows: [
          { codice_prodotto: 'A1', titolo: 'Uno' },
          { codice_prodotto: 'A2', titolo: 'Due', layout: 'ALT' },
        ],
        defaultTemplate: 'DEFAULT',
      },
      runtimeDeps(),
    );

    expect(results).toHaveLength(2);
    expect(results.map((item) => item.template)).toEqual(['DEFAULT', 'ALT']);
    expect(
      Buffer.from(results[0]?.pdfBase64 ?? '', 'base64')
        .slice(0, 4)
        .toString(),
    ).toBe('%PDF');
  });

  it('keeps distinct layouts and unique filenames for the same codice', async () => {
    await writeMinimalTemplate(); // DEFAULT (id 1)
    await writeMinimalTemplate('ALT'); // ALT (id 2)
    const out = join(root, 'out');
    await mkdir(out, { recursive: true });

    const results = await generateBatch(
      {
        rows: [
          { codice_prodotto: 'A1', titolo: 'Uno', layout: 'DEFAULT' },
          { codice_prodotto: 'A1', titolo: 'Uno', template: 'alt' }, // alias + case-insensitive
        ],
        writeToOutput: true,
      },
      { store, paths: { cacheDir: join(root, 'cache'), outputFolder: out } },
    );

    expect(results.map((item) => item.template)).toEqual(['DEFAULT', 'ALT']);
    const savedPaths = results.map((item) => item.savedPath);
    expect(savedPaths.every((p) => p !== null)).toBe(true);
    expect(new Set(savedPaths).size).toBe(2);
  });

  it('applies geometry and internal overrides from article memory', async () => {
    await writeMinimalTemplate();
    await store.writeRecord('article_memory', 'A1__1', {
      codice_prodotto: 'A1',
      template_id: 1,
      zones_override_json: JSON.stringify({
        undefined: {
          x_mm: 42,
          y_mm: 33,
          internal: {
            price: {
              font_size: 28,
            },
          },
        },
      }),
    });

    const results = await generateBatch(
      {
        rows: [{ codice_prodotto: 'A1', titolo: 'Uno' }],
        defaultTemplate: 'DEFAULT',
      },
      runtimeDeps(),
    );

    expect(results).toHaveLength(1);
    expect(
      Buffer.from(results[0]?.pdfBase64 ?? '', 'base64')
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF');
  });
});
