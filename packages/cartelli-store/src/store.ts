// File-based store for the cartelli catalogs, designed for a shared network folder
// used by up to ~3 users without any server. Each small catalog record is its own
// JSON file written atomically (temp + rename) so concurrent edits to *different*
// records never collide; edits to the *same* record are guarded with optimistic
// locking (compare-and-write on a content hash). The large master dataset (17k rows)
// is kept as a single read-mostly file instead of one-file-per-record.

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const CARTELLI_STORE_SCHEMA_VERSION = 1;

export type Json = Record<string, unknown>;

export type CatalogDir =
  | 'templates'
  | 'price_blocks'
  | 'rate_blocks'
  | 'bollini'
  | 'article_memory';

const CATALOG_DIRS: CatalogDir[] = [
  'templates',
  'price_blocks',
  'rate_blocks',
  'bollini',
  'article_memory',
];

export interface VersionedRecord {
  data: Json;
  version: string;
}

/** Thrown by guarded writes when the on-disk record changed since it was read. */
export class ConflictError extends Error {
  constructor(public readonly relPath: string) {
    super(`Record '${relPath}' was modified by someone else; reload and retry.`);
    this.name = 'ConflictError';
  }
}

function hashOf(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function safeName(key: string): string {
  const cleaned = key.replace(/[^\w.-]/g, '_').slice(0, 120);
  return cleaned || 'unnamed';
}

export class FileStore {
  constructor(private readonly root: string) {}

  private dirPath(dir: CatalogDir): string {
    return join(this.root, dir);
  }
  private recordPath(dir: CatalogDir, key: string): string {
    return join(this.dirPath(dir), `${safeName(key)}.json`);
  }

  async init(): Promise<void> {
    await mkdir(this.root, { recursive: true });
    for (const dir of CATALOG_DIRS) await mkdir(this.dirPath(dir), { recursive: true });
    const metaPath = join(this.root, 'cartelli.meta.json');
    if ((await readTextOrNull(metaPath)) === null) {
      await atomicWriteText(metaPath, stringify({ schemaVersion: CARTELLI_STORE_SCHEMA_VERSION }));
    }
  }

  async writeRecord(dir: CatalogDir, key: string, data: Json): Promise<void> {
    const payload: Json = { schemaVersion: CARTELLI_STORE_SCHEMA_VERSION, ...data };
    await atomicWriteText(this.recordPath(dir, key), stringify(payload));
  }

  async readRecord(dir: CatalogDir, key: string): Promise<VersionedRecord | null> {
    const text = await readTextOrNull(this.recordPath(dir, key));
    if (text === null) return null;
    return { data: JSON.parse(text) as Json, version: hashOf(text) };
  }

  async deleteRecord(dir: CatalogDir, key: string): Promise<void> {
    try {
      await unlink(this.recordPath(dir, key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  /** Optimistic write: fails with ConflictError if the record changed since `expectedVersion`. */
  async writeRecordGuarded(
    dir: CatalogDir,
    key: string,
    data: Json,
    expectedVersion: string | null,
  ): Promise<void> {
    const current = await readTextOrNull(this.recordPath(dir, key));
    const currentVersion = current === null ? null : hashOf(current);
    if (currentVersion !== expectedVersion) throw new ConflictError(`${dir}/${key}`);
    await this.writeRecord(dir, key, data);
  }

  async readAll(dir: CatalogDir): Promise<Json[]> {
    let names: string[];
    try {
      names = await readdir(this.dirPath(dir));
    } catch {
      return [];
    }
    const out: Json[] = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const text = await readTextOrNull(join(this.dirPath(dir), name));
      if (text !== null) out.push(JSON.parse(text) as Json);
    }
    return out;
  }

  async writeMaster(items: Json[]): Promise<void> {
    await atomicWriteText(
      join(this.root, 'master.json'),
      stringify({ schemaVersion: CARTELLI_STORE_SCHEMA_VERSION, items }),
    );
  }

  async readMaster(): Promise<Json[]> {
    const text = await readTextOrNull(join(this.root, 'master.json'));
    if (text === null) return [];
    const parsed = JSON.parse(text) as { items?: Json[] };
    return parsed.items ?? [];
  }

  async writeSettings(settings: Record<string, string>): Promise<void> {
    await atomicWriteText(
      join(this.root, 'settings.json'),
      stringify({ schemaVersion: CARTELLI_STORE_SCHEMA_VERSION, settings }),
    );
  }

  async readSettings(): Promise<Record<string, string>> {
    const text = await readTextOrNull(join(this.root, 'settings.json'));
    if (text === null) return {};
    const parsed = JSON.parse(text) as { settings?: Record<string, string> };
    return parsed.settings ?? {};
  }
}

function stringify(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

async function readTextOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

let tmpCounter = 0;
async function atomicWriteText(path: string, text: string): Promise<void> {
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}-${tmpCounter++}`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, path);
}
