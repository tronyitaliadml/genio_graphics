import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrateDbToStore } from './migrate';
import { FileStore } from './store';

function buildFixture(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE templates (id INTEGER PRIMARY KEY, name TEXT, zones_json TEXT);
    CREATE TABLE price_blocks (id INTEGER PRIMARY KEY, keyword TEXT, elements_json TEXT);
    CREATE TABLE rate_blocks (id INTEGER PRIMARY KEY, keyword TEXT);
    CREATE TABLE bollini (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE article_memory (id INTEGER PRIMARY KEY, codice_prodotto TEXT, template_id INTEGER);
    CREATE TABLE master_products (codice_prodotto TEXT PRIMARY KEY, categoria TEXT);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO templates VALUES (2,'LAYOUT ORIZZONTALE','[{"zone_type":"title","x_mm":10}]');
    INSERT INTO price_blocks VALUES (1,'SOTTOCOSTO','[]');
    INSERT INTO rate_blocks VALUES (1,'RATA 20 MESI');
    INSERT INTO bollini VALUES (1,'CLASSE A');
    INSERT INTO master_products VALUES ('A1','TV'),('B2','FRIGO');
    INSERT INTO settings VALUES ('output_folder','/out'),('ai_enabled','0');
  `);
  db.close();
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cartelli-mig-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('migrateDbToStore', () => {
  it('converts every table into the file store', async () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixture(dbPath);

    const counts = await migrateDbToStore(dbPath, join(dir, 'store'));
    expect(counts).toMatchObject({
      templates: 1,
      priceBlocks: 1,
      rateBlocks: 1,
      bollini: 1,
      masterProducts: 2,
      settings: 2,
    });

    const store = new FileStore(join(dir, 'store'));
    const templates = await store.readAll('templates');
    expect(templates).toHaveLength(1);
    expect(Array.isArray(templates[0]?.['zones'])).toBe(true);
    expect(await store.readMaster()).toHaveLength(2);
    expect((await store.readSettings())['output_folder']).toBe('/out');
  });
});
