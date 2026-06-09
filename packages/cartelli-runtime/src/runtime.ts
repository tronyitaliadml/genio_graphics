import { Buffer } from 'node:buffer';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import {
  type Article,
  type Bollino,
  generate,
  normalizeZone,
  type PriceBlock,
  type RateBlock,
  type SharedContext,
  type Template,
  type Zone,
} from '@open-codesign/cartelli-engine';
import { fetchImageCached, removeBg } from '@open-codesign/cartelli-io';
import type { FileStore, Json } from '@open-codesign/cartelli-store';
import { resolveCartelliPath, resolveCartelliSettingsPaths } from './paths';

export interface RuntimeLogger {
  warn(message: string): void;
}

export interface RuntimePaths {
  cacheDir: string;
  outputFolder?: string;
  uploadsDir?: string;
}

export interface CartelliRuntimeDeps {
  store: FileStore;
  paths: RuntimePaths;
  logger?: RuntimeLogger;
}

export interface BuildSharedOptions {
  fontsFolder?: string;
  logosFolder?: string;
  imagesFolder?: string;
  logger?: RuntimeLogger;
}

export interface PreparedArticleDeps extends CartelliRuntimeDeps {
  settings?: Record<string, string>;
}

export interface GenPdfDeps extends CartelliRuntimeDeps {
  settings?: Record<string, string>;
}

export interface GenerateBatchRequest {
  rows: Article[];
  defaultTemplate?: string;
  writeToOutput?: boolean;
}

export interface GenerateBatchItem {
  codice: string;
  titolo: string;
  template: string;
  pdfBase64: string;
  savedPath: string | null;
}

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;
const FONT_EXTENSIONS = ['.ttf', '.otf'] as const;

interface RuntimeCache {
  masterItems?: Json[];
  masterByCode?: Map<string, Json>;
  fontFolder?: string;
  fontMap?: Map<string, string>;
}

const CACHE = new WeakMap<FileStore, RuntimeCache>();

function cacheFor(store: FileStore): RuntimeCache {
  let cache = CACHE.get(store);
  if (cache === undefined) {
    cache = {};
    CACHE.set(store, cache);
  }
  return cache;
}

export function invalidateCartelliRuntimeCache(store: FileStore): void {
  CACHE.delete(store);
}

function stringField(value: unknown): string {
  return value == null ? '' : String(value);
}

function asRecord(value: Json): Record<string, unknown> {
  return value;
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || value.trim().length === 0) return {};
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || value.trim().length === 0) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeTemplate(raw: Template | Json): Template {
  const record = raw as Record<string, unknown>;
  const zonesRaw = Array.isArray(record['zones'])
    ? record['zones']
    : parseJsonArray(record['zones_json']);
  return {
    page_width_mm: Number(record['page_width_mm'] ?? 210),
    page_height_mm: Number(record['page_height_mm'] ?? 297),
    background_color: stringField(record['background_color'] ?? '#FFFFFF'),
    zones: zonesRaw.map((zone) => normalizeZone(zone as Partial<Zone>)),
  };
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function walkFontFiles(dir: string, out: Map<string, string>): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(dir, entry);
    const info = await stat(path);
    if (info.isDirectory()) {
      await walkFontFiles(path, out);
    } else if (FONT_EXTENSIONS.includes(extname(entry).toLowerCase() as '.ttf' | '.otf')) {
      out.set(entry.replace(/\.[^.]+$/u, ''), path);
    }
  }
}

export async function fontMapFor(
  store: FileStore,
  fontsFolder: string,
): Promise<Map<string, string>> {
  const cache = cacheFor(store);
  if (cache.fontMap !== undefined && cache.fontFolder === fontsFolder) return cache.fontMap;
  const map = new Map<string, string>();
  if (fontsFolder.trim().length > 0) await walkFontFiles(fontsFolder, map);
  cache.fontFolder = fontsFolder;
  cache.fontMap = map;
  return map;
}

export async function loadMasterMap(store: FileStore): Promise<Map<string, Json>> {
  const cache = cacheFor(store);
  if (cache.masterByCode !== undefined) return cache.masterByCode;
  const items = await store.readMaster();
  const map = new Map<string, Json>();
  for (const item of items) {
    const record = asRecord(item);
    const code = stringField(record['codice_prodotto'] ?? record['codice']);
    if (code.trim().length > 0) map.set(code.trim(), item);
  }
  cache.masterItems = items;
  cache.masterByCode = map;
  return map;
}

async function readDirSafe(folder: string): Promise<string[]> {
  if (!folder || !(await fileExists(folder))) return [];
  try {
    return await readdir(folder);
  } catch {
    return [];
  }
}

function findLogo(folder: string, files: readonly string[], categoria: string): string | null {
  if (!folder || !categoria) return null;
  const needle = `-${categoria}`.toUpperCase();
  for (const file of files) {
    if (file.toUpperCase().includes(needle)) return join(folder, file);
  }
  return null;
}

function findProductImage(folder: string, files: readonly string[], codice: string): string | null {
  if (!folder || !codice) return null;
  const exact = new Set(files);
  for (const ext of IMAGE_EXTENSIONS)
    if (exact.has(`${codice}${ext}`)) return join(folder, `${codice}${ext}`);
  const upper = codice.toUpperCase();
  for (const file of files) {
    if (file.replace(/\.[^.]+$/u, '').toUpperCase() === upper) return join(folder, file);
  }
  return null;
}

function byKeyword<T extends PriceBlock | RateBlock>(items: Json[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const item of items) {
    const keyword = stringField(item['keyword']).trim();
    if (keyword.length > 0) out.set(keyword.toLowerCase(), item as T);
  }
  return out;
}

function parseBollino(item: Json): Bollino {
  return item as Bollino;
}

export async function buildSharedContext(
  store: FileStore,
  opts: BuildSharedOptions = {},
): Promise<SharedContext> {
  const logosFolder = resolveCartelliPath(opts.logosFolder ?? '');
  const imagesFolder = resolveCartelliPath(opts.imagesFolder ?? '');
  const [priceBlocks, rateBlocks, bollini, masterMap, fontMap, logoFiles, imageFiles] =
    await Promise.all([
      store.readAll('price_blocks'),
      store.readAll('rate_blocks'),
      store.readAll('bollini'),
      loadMasterMap(store),
      fontMapFor(store, resolveCartelliPath(opts.fontsFolder ?? '')),
      readDirSafe(logosFolder),
      readDirSafe(imagesFolder),
    ]);
  const prices = byKeyword<PriceBlock>(priceBlocks);
  const rates = byKeyword<RateBlock>(rateBlocks);
  const logger = opts.logger;
  const shared: SharedContext = {
    io: {
      readFile: async (path) => {
        try {
          return await readFile(path);
        } catch {
          return null;
        }
      },
    },
    loadFont: async (name) => {
      const path = fontMap.get(name);
      if (path === undefined) return null;
      try {
        return await readFile(path);
      } catch {
        return null;
      }
    },
    bollini: bollini.map(parseBollino),
    getMaster: (codice) => masterMap.get(codice.trim()) ?? null,
    getPriceBlock: (keyword) => prices.get(keyword.trim().toLowerCase()) ?? null,
    getRateBlock: (keyword) => rates.get(keyword.trim().toLowerCase()) ?? null,
    findLogo: (categoria) => findLogo(logosFolder, logoFiles, categoria),
    findProductImage: (codice) => findProductImage(imagesFolder, imageFiles, codice),
  };
  if (logger !== undefined) shared.logger = logger;
  return shared;
}

function removeBgKeys(settings: Record<string, string>): string[] {
  return (settings['removebg_api_keys'] ?? '')
    .split(/[\n,;]/u)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export async function prepareArticle(
  article: Article,
  deps: PreparedArticleDeps,
): Promise<Article> {
  const settings = deps.settings ?? (await deps.store.readSettings());
  const out: Article = { ...article };
  let imageUrl = stringField(out['image_url']);
  const codice = stringField(out['codice_prodotto']);
  if (!imageUrl && codice) {
    const master = await loadMasterMap(deps.store);
    const m = master.get(codice);
    if (m !== undefined) imageUrl = stringField(m['image_url']);
  }
  if (imageUrl.startsWith('http')) {
    const local = await fetchImageCached(imageUrl, deps.paths.cacheDir, {
      ...(deps.logger !== undefined ? { logger: deps.logger } : {}),
    });
    if (local !== null) out['image_url'] = local;
  } else if (imageUrl) {
    out['image_url'] = resolveCartelliPath(imageUrl);
  }
  const currentImage = stringField(out['image_url']);
  if (
    settings['removebg_enabled'] === '1' &&
    currentImage.length > 0 &&
    !currentImage.startsWith('http')
  ) {
    const keys = removeBgKeys(settings);
    if (keys.length > 0) {
      out['image_url'] = await removeBg(currentImage, keys, join(deps.paths.cacheDir, 'nobg'), {
        ...(deps.logger !== undefined ? { logger: deps.logger } : {}),
      });
    }
  }
  return out;
}

export async function genPdf(
  template: Template | Json,
  article: Article,
  deps: GenPdfDeps,
): Promise<Uint8Array> {
  const settings = resolveCartelliSettingsPaths(deps.settings ?? (await deps.store.readSettings()));
  const shared = await buildSharedContext(deps.store, {
    fontsFolder: settings['fonts_folder'] ?? '',
    logosFolder: settings['logos_folder'] ?? '',
    imagesFolder: settings['images_folder'] ?? '',
    ...(deps.logger !== undefined ? { logger: deps.logger } : {}),
  });
  return generate(
    normalizeTemplate(template),
    await prepareArticle(article, { ...deps, settings }),
    shared,
  );
}

function templateName(raw: Json): string {
  return stringField(raw['name']);
}

function templateId(raw: Json): string {
  return stringField(raw['id']);
}

async function templateForRow(
  templates: Json[],
  row: Article,
  defaultTemplate?: string,
): Promise<Json | null> {
  const byName = new Map(
    templates.map((template) => [templateName(template).trim().toLowerCase(), template]),
  );
  // The layout column may be named "layout" or "template" and is matched
  // case-insensitively, so two rows with the same codice but different layouts
  // resolve to their own template (not the first one read).
  const rowLayout = stringField(row['layout'] ?? row['template'])
    .trim()
    .toLowerCase();
  if (rowLayout.length > 0 && byName.has(rowLayout)) return byName.get(rowLayout) ?? null;
  const def = (defaultTemplate ?? '').trim().toLowerCase();
  if (def.length > 0 && byName.has(def)) return byName.get(def) ?? null;
  return templates[0] ?? null;
}

function applyMemoryOverrides(template: Json, memory: Json | null): Json {
  if (memory === null) return template;
  const override = parseJsonObject(memory['zones_override_json'] ?? memory['zones_override']);
  const zones = parseJsonArray(template['zones'] ?? template['zones_json']).map((zone) => {
    const z = { ...(zone as Record<string, unknown>) };
    const key = stringField(z['id'] ?? z['zone_id']);
    const rawOverride = key.length > 0 ? override[key] : undefined;
    if (typeof rawOverride !== 'object' || rawOverride === null || Array.isArray(rawOverride))
      return z;
    const o = rawOverride as Record<string, unknown>;
    const internal = o['internal'];
    const geom = { ...o };
    delete geom['internal'];
    return {
      ...z,
      ...geom,
      ...(typeof internal === 'object' && internal !== null
        ? { internal_overrides: internal }
        : {}),
    };
  });
  return { ...template, zones };
}

function safePdfName(value: string): string {
  return basename(value || 'cartello').replace(/[^\w.-]/g, '_');
}

export async function generateBatch(
  request: GenerateBatchRequest,
  deps: CartelliRuntimeDeps,
): Promise<GenerateBatchItem[]> {
  const settings = resolveCartelliSettingsPaths(await deps.store.readSettings());
  const outputFolder = deps.paths.outputFolder ?? settings['output_folder'] ?? '';
  const templates = await deps.store.readAll('templates');
  const results: GenerateBatchItem[] = [];
  const usedNames = new Set<string>();
  for (const row of request.rows) {
    const codice = stringField(row['codice_prodotto']);
    if (codice.length === 0) continue;
    const template = await templateForRow(templates, row, request.defaultTemplate);
    if (template === null) continue;
    const memory = await deps.store.readRecord(
      'article_memory',
      `${codice}__${templateId(template)}`,
    );
    const effectiveTemplate = applyMemoryOverrides(template, memory?.data ?? null);
    const bytes = await genPdf(effectiveTemplate, row, { ...deps, settings });
    let savedPath: string | null = null;
    if (
      request.writeToOutput === true &&
      outputFolder.length > 0 &&
      (await fileExists(outputFolder))
    ) {
      // Unique filename so two rows with the same codice (different layouts)
      // don't overwrite each other.
      let base = safePdfName(codice);
      if (usedNames.has(base)) {
        base = safePdfName(`${codice}__${templateName(template)}`);
        let counter = 2;
        while (usedNames.has(base))
          base = safePdfName(`${codice}__${templateName(template)}-${counter++}`);
      }
      usedNames.add(base);
      savedPath = join(outputFolder, `${base}.pdf`);
      await writeFile(savedPath, bytes);
    }
    results.push({
      codice,
      titolo: stringField(row['titolo']),
      template: templateName(template),
      pdfBase64: Buffer.from(bytes).toString('base64'),
      savedPath,
    });
  }
  return results;
}

export async function ensureRuntimeDirs(paths: RuntimePaths): Promise<void> {
  await mkdir(paths.cacheDir, { recursive: true });
  if (paths.uploadsDir !== undefined) await mkdir(paths.uploadsDir, { recursive: true });
}
