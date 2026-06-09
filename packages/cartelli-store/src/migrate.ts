// One-shot converter: reads the legacy production SQLite (pdf_generator.db) and
// writes the file-based store. Used once when adopting the new app; node:sqlite is
// a Node built-in (no shipped dependency). Small catalogs become one file per record;
// master_products (~17k rows) becomes a single dataset file.

import { DatabaseSync } from 'node:sqlite';
import { type CatalogDir, FileStore } from './store';

export interface MigrationCounts {
  templates: number;
  priceBlocks: number;
  rateBlocks: number;
  bollini: number;
  masterProducts: number;
  articleMemory: number;
  settings: number;
}

type Row = Record<string, unknown>;

function parseJsonArray(value: unknown): unknown[] {
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function migrateDbToStore(
  dbPath: string,
  storeRoot: string,
): Promise<MigrationCounts> {
  const db = new DatabaseSync(dbPath);
  try {
    const store = new FileStore(storeRoot);
    await store.init();
    const rows = (sql: string): Row[] => db.prepare(sql).all() as Row[];

    const writeEach = async (dir: CatalogDir, list: Row[], keyOf: (r: Row) => string) => {
      for (const r of list) await store.writeRecord(dir, keyOf(r), r);
    };

    const templates = rows('SELECT * FROM templates');
    for (const t of templates) {
      await store.writeRecord('templates', String(t['id']), {
        ...t,
        zones: parseJsonArray(t['zones_json']),
      });
    }

    const priceBlocks = rows('SELECT * FROM price_blocks');
    await writeEach('price_blocks', priceBlocks, (r) => String(r['keyword']));

    const rateBlocks = rows('SELECT * FROM rate_blocks');
    await writeEach('rate_blocks', rateBlocks, (r) => String(r['keyword']));

    const bollini = rows('SELECT * FROM bollini');
    await writeEach('bollini', bollini, (r) => String(r['id']));

    const memory = rows('SELECT * FROM article_memory');
    await writeEach(
      'article_memory',
      memory,
      (r) => `${r['codice_prodotto']}__${r['template_id']}`,
    );

    const master = rows('SELECT * FROM master_products');
    await store.writeMaster(master);

    const settingsRows = rows('SELECT key, value FROM settings');
    const settings: Record<string, string> = {};
    for (const s of settingsRows) {
      const value = s['value'];
      settings[String(s['key'])] = value == null ? '' : String(value);
    }
    await store.writeSettings(settings);

    return {
      templates: templates.length,
      priceBlocks: priceBlocks.length,
      rateBlocks: rateBlocks.length,
      bollini: bollini.length,
      masterProducts: master.length,
      articleMemory: memory.length,
      settings: settingsRows.length,
    };
  } finally {
    db.close();
  }
}
