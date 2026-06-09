import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, FileStore } from './store';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cartelli-store-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('FileStore', () => {
  it('round-trips a catalog record with schemaVersion', async () => {
    const store = new FileStore(root);
    await store.init();
    await store.writeRecord('templates', '7', { id: 7, name: 'LAYOUT X', zones: [] });
    const all = await store.readAll('templates');
    expect(all).toHaveLength(1);
    expect(all[0]?.['name']).toBe('LAYOUT X');
    expect(all[0]?.['schemaVersion']).toBe(1);
  });

  it('stores master as a single dataset and reads it back', async () => {
    const store = new FileStore(root);
    await store.init();
    await store.writeMaster([{ codice_prodotto: 'A1' }, { codice_prodotto: 'B2' }]);
    expect(await store.readMaster()).toHaveLength(2);
  });

  it('round-trips settings', async () => {
    const store = new FileStore(root);
    await store.init();
    await store.writeSettings({ output_folder: '/x', ai_enabled: '0' });
    expect(await store.readSettings()).toEqual({ output_folder: '/x', ai_enabled: '0' });
  });

  it('guards concurrent edits with optimistic locking', async () => {
    const store = new FileStore(root);
    await store.init();
    await store.writeRecord('bollini', '1', { id: 1, name: 'CLASSE A' });
    const rec = await store.readRecord('bollini', '1');
    const version = rec?.version ?? null;

    await store.writeRecordGuarded('bollini', '1', { id: 1, name: 'CLASSE A+' }, version);

    await expect(
      store.writeRecordGuarded('bollini', '1', { id: 1, name: 'STALE' }, version),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('deletes catalog records idempotently', async () => {
    const store = new FileStore(root);
    await store.init();
    await store.writeRecord('price_blocks', 'PROMO', { keyword: 'PROMO' });

    await store.deleteRecord('price_blocks', 'PROMO');
    await store.deleteRecord('price_blocks', 'PROMO');

    expect(await store.readAll('price_blocks')).toEqual([]);
  });
});
