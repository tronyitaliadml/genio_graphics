import { Buffer } from 'node:buffer';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import {
  type Article,
  type BatchRow,
  type BollinoRecord,
  type BootstrapResult,
  CARTELLI_CHANNELS,
  CARTELLI_IPC_VERSION,
  type DescribeResult,
  type ExportItem,
  type GenerateBatchResult,
  type GenerateResult,
  type ImportRowsResult,
  type MasterImportResult,
  type MigrateDbResult,
  type OkResult,
  type PriceBlockRecord,
  type RateBlockRecord,
  type ReadFileResult,
  type SavedIdResult,
  type SavePdfsResult,
  type TemplateRecord,
} from '@open-codesign/cartelli-engine';
import { importRows } from '@open-codesign/cartelli-io';
import {
  DEFAULT_CATEGORY_GUIDELINES,
  DEFAULT_SYSTEM_PROMPT,
  ensureRuntimeDirs,
  generateBatch,
  generateDescription,
  genPdf,
  invalidateCartelliRuntimeCache,
  resolveCartelliPath,
  resolveCartelliSettingsPaths,
} from '@open-codesign/cartelli-runtime';
import { FileStore, type Json, migrateDbToStore } from '@open-codesign/cartelli-store';
import { complete } from '@open-codesign/providers';
import { type ChatMessage, CodesignError, ERROR_CODES, hydrateConfig } from '@open-codesign/shared';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { getCodexTokenStore } from '../codex-oauth-ipc';
import { readConfig, writeConfig } from '../config';
import { app, ipcMain } from '../electron-runtime';
import { getLogger } from '../logger';
import {
  getApiKeyForProvider,
  getCachedConfig,
  hasApiKeyForProvider,
  setCachedConfig,
} from '../onboarding/config-cache';
import { resolveActiveModel } from '../provider-settings';
import { resolveCredentialForProvider } from '../resolve-api-key';
import { assertCartelliAssetAllowed } from './asset-guard';

const logger = getLogger('cartelli-ipc');
const DEFAULT_STORE_DIR = 'cartelli-store';
const DEFAULT_CACHE_DIR = 'cartelli-cache';
const DEFAULT_UPLOADS_DIR = 'cartelli-uploads';

type RawRecord = Record<string, unknown>;

interface RuntimeEnv {
  store: FileStore;
  storeRoot: string;
  cacheDir: string;
  uploadsDir: string;
}

function ok(): OkResult {
  return { schemaVersion: CARTELLI_IPC_VERSION, ok: true };
}

function assertObject(raw: unknown, context: string): RawRecord {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new CodesignError(`${context} expects an object payload`, ERROR_CODES.IPC_BAD_INPUT);
  }
  return raw as RawRecord;
}

function assertKnownFields(record: RawRecord, allowed: readonly string[], context: string): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      throw new CodesignError(
        `${context} contains unsupported field "${key}"`,
        ERROR_CODES.IPC_BAD_INPUT,
      );
    }
  }
}

function requireSchema(record: RawRecord, context: string): void {
  if (record['schemaVersion'] !== CARTELLI_IPC_VERSION) {
    throw new CodesignError(
      `${context} expects schemaVersion ${CARTELLI_IPC_VERSION}`,
      ERROR_CODES.IPC_BAD_INPUT,
    );
  }
}

function parsePayload(raw: unknown, allowed: readonly string[], context: string): RawRecord {
  const record = assertObject(raw, context);
  assertKnownFields(record, allowed, context);
  requireSchema(record, context);
  return record;
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new CodesignError(`${field} must be a string`, ERROR_CODES.IPC_BAD_INPUT);
  }
  return value;
}

function asObjectField(value: unknown, field: string): RawRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new CodesignError(`${field} must be an object`, ERROR_CODES.IPC_BAD_INPUT);
  }
  return value as RawRecord;
}

function optionalNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function defaultStoreRoot(): string {
  return join(app.getPath('userData'), DEFAULT_STORE_DIR);
}

async function configuredStoreRoot(): Promise<string> {
  const cfg = await readConfig();
  const configured = cfg?.cartelliStoreRoot?.trim();
  return configured && configured.length > 0 ? configured : defaultStoreRoot();
}

async function getStoreRootResult(): Promise<{
  schemaVersion: number;
  root: string;
  isDefault: boolean;
}> {
  const cfg = await readConfig();
  const configured = cfg?.cartelliStoreRoot?.trim();
  if (configured && configured.length > 0) {
    return { schemaVersion: CARTELLI_IPC_VERSION, root: configured, isDefault: false };
  }
  return { schemaVersion: CARTELLI_IPC_VERSION, root: defaultStoreRoot(), isDefault: true };
}

async function getStoreRoot(
  raw: unknown,
): Promise<{ schemaVersion: number; root: string; isDefault: boolean }> {
  parsePayload(raw, ['schemaVersion'], CARTELLI_CHANNELS.getStoreRoot);
  return getStoreRootResult();
}

// Memoized so the long-lived FileStore instance keeps the cartelli-runtime cache
// (font map + 17k master index) warm across IPC calls instead of rebuilding it
// every time. Settings writes call invalidateCartelliRuntimeCache(env.store).
let envPromise: Promise<RuntimeEnv> | null = null;

async function createRuntimeEnv(): Promise<RuntimeEnv> {
  const storeRoot = await configuredStoreRoot();
  const store = new FileStore(storeRoot);
  await store.init();
  const cacheDir = join(app.getPath('userData'), DEFAULT_CACHE_DIR);
  const uploadsDir = join(app.getPath('userData'), DEFAULT_UPLOADS_DIR);
  await ensureRuntimeDirs({ cacheDir, uploadsDir });
  return { store, storeRoot, cacheDir, uploadsDir };
}

function runtimeEnv(): Promise<RuntimeEnv> {
  if (envPromise === null) envPromise = createRuntimeEnv();
  return envPromise;
}

function resetRuntimeEnv(): void {
  envPromise = null;
}

function recordName(record: Json): string {
  return String(record['name'] ?? '');
}

function recordKeyword(record: Json): string {
  return String(record['keyword'] ?? '');
}

function recordId(record: Json): number {
  return Number(record['id'] ?? 0);
}

async function nextNumericId(store: FileStore, dir: 'templates' | 'bollini'): Promise<number> {
  const rows = await store.readAll(dir);
  return rows.reduce((max, row) => Math.max(max, recordId(row)), 0) + 1;
}

function toTemplateRecord(raw: Json): TemplateRecord {
  return {
    id: recordId(raw),
    name: recordName(raw),
    description: typeof raw['description'] === 'string' ? raw['description'] : '',
    page_width_mm: optionalNumber(raw['page_width_mm'], 210),
    page_height_mm: optionalNumber(raw['page_height_mm'], 297),
    background_color:
      typeof raw['background_color'] === 'string' ? raw['background_color'] : '#FFFFFF',
    zones: Array.isArray(raw['zones']) ? (raw['zones'] as TemplateRecord['zones']) : [],
  };
}

async function bootstrap(): Promise<BootstrapResult> {
  const env = await runtimeEnv();
  const settings = resolveCartelliSettingsPaths(await env.store.readSettings());
  const [templates, priceBlocks, rateBlocks, bollini] = await Promise.all([
    env.store.readAll('templates'),
    env.store.readAll('price_blocks'),
    env.store.readAll('rate_blocks'),
    env.store.readAll('bollini'),
  ]);
  const fontsFolder = settings['fonts_folder'] ?? '';
  return {
    schemaVersion: CARTELLI_IPC_VERSION,
    templates: templates.map(toTemplateRecord),
    priceBlocks: Object.fromEntries(
      priceBlocks.map((block) => [recordKeyword(block), block as unknown as PriceBlockRecord]),
    ),
    rateBlocks: Object.fromEntries(
      rateBlocks.map((block) => [recordKeyword(block), block as unknown as RateBlockRecord]),
    ),
    bollini: bollini.map((item) => item as unknown as BollinoRecord),
    settings: { ...settings, cartelli_store_root: env.storeRoot },
    previewArticles: parsePreviewArticles(settings['preview_articles_json']),
    fontsAvailable: fontsFolder.length > 0 ? await listFontNames(fontsFolder) : [],
    aiPromptDefaults: {
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      categoryGuidelines: DEFAULT_CATEGORY_GUIDELINES,
    },
  };
}

function parsePreviewArticles(value: string | undefined): Article[] {
  if (value === undefined || value.trim().length === 0) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as Article[]) : [];
  } catch {
    return [];
  }
}

async function listFontNames(folder: string): Promise<string[]> {
  const names: string[] = [];
  async function walk(dir: string): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry);
      const info = await stat(path);
      if (info.isDirectory()) await walk(path);
      else if (/\.(ttf|otf)$/iu.test(entry)) names.push(entry.replace(/\.[^.]+$/u, ''));
    }
  }
  await walk(folder);
  return names.sort();
}

async function writeTempImport(
  filename: string,
  contentBase64: string,
  prefix: string,
): Promise<string> {
  const safe = basename(filename).replace(/[^\w.-]/gu, '_') || 'import.csv';
  const path = join(tmpdir(), `${prefix}_${Date.now()}_${safe}`);
  await writeFile(path, Buffer.from(contentBase64, 'base64'));
  return path;
}

async function importFile(raw: unknown): Promise<ImportRowsResult> {
  const r = parsePayload(
    raw,
    ['schemaVersion', 'filename', 'contentBase64'],
    CARTELLI_CHANNELS.importRows,
  );
  const tmp = await writeTempImport(
    asString(r['filename'], 'filename'),
    asString(r['contentBase64'], 'contentBase64'),
    'cartelli',
  );
  try {
    const rows = await importRows(tmp);
    return {
      schemaVersion: CARTELLI_IPC_VERSION,
      rows,
      columns: rows[0] === undefined ? [] : Object.keys(rows[0]),
    };
  } finally {
    await rm(tmp, { force: true });
  }
}

async function masterImport(raw: unknown): Promise<MasterImportResult> {
  const r = parsePayload(
    raw,
    ['schemaVersion', 'filename', 'contentBase64'],
    CARTELLI_CHANNELS.masterImport,
  );
  const env = await runtimeEnv();
  const settings = resolveCartelliSettingsPaths(await env.store.readSettings());
  const tmp = await writeTempImport(
    asString(r['filename'], 'filename'),
    asString(r['contentBase64'], 'contentBase64'),
    'cartelli_master',
  );
  try {
    const rows = (await importRows(tmp)).map((row) => ({
      codice_prodotto: pickField(row, settings['master_map_codice'], [
        'codice_prodotto',
        'codice',
        'cod',
        'codicearticolo',
        'codice articolo',
      ]),
      categoria: pickField(row, settings['master_map_categoria'], ['categoria']),
      image_url: pickField(row, settings['master_map_image_url'], ['image_url', 'url', 'immagine']),
      ean: pickField(row, settings['master_map_ean'], ['ean', 'ean13', 'barcode', 'codice_ean']),
      icecat: pickField(row, settings['master_map_icecat'], ['icecat']),
      icecat_url: pickField(row, settings['master_map_icecat_url'], [
        'link icecat',
        'icecat url',
        'url icecat',
        'link icecat xml',
        'icecat_url',
        'link_icecat',
      ]),
      ecat: pickField(row, settings['master_map_ecat'], ['ecat']),
      descrizione: pickField(row, settings['master_map_descrizione'], [
        'descrizione',
        'descr',
        'descrizioneart',
        'descrizione art',
        'description',
      ]),
      marca: pickField(row, settings['master_map_marca'], ['marca', 'brand']),
      extra: row,
    }));
    await env.store.writeMaster(rows);
    return { schemaVersion: CARTELLI_IPC_VERSION, count: rows.length };
  } finally {
    await rm(tmp, { force: true });
  }
}

// Resolve a master column by its configured mapping first, then by a list of
// case-insensitive aliases (mirrors the menabò MASTER_ALIASES). Empty cells fall
// through so a blank mapped column still tries the aliases.
function pickField(
  row: Record<string, string>,
  mapped: string | undefined,
  aliases: readonly string[],
): string {
  if (mapped !== undefined && mapped.length > 0) {
    const direct = row[mapped];
    if (direct != null && String(direct).trim().length > 0) return String(direct).trim();
  }
  for (const alias of aliases) {
    for (const [key, value] of Object.entries(row)) {
      if (
        normalizeMasterHeader(key) === normalizeMasterHeader(alias) &&
        String(value).trim().length > 0
      ) {
        return String(value).trim();
      }
    }
  }
  return '';
}

function normalizeMasterHeader(value: string): string {
  return value.trim().toUpperCase().replace(/_/gu, ' ');
}

async function generateOne(raw: unknown): Promise<GenerateResult> {
  const r = parsePayload(raw, ['schemaVersion', 'template', 'article'], CARTELLI_CHANNELS.generate);
  const env = await runtimeEnv();
  const bytes = await genPdf(
    asObjectField(r['template'], 'template'),
    asObjectField(r['article'], 'article'),
    {
      store: env.store,
      paths: { cacheDir: env.cacheDir },
      logger,
    },
  );
  return { schemaVersion: CARTELLI_IPC_VERSION, pdfBase64: Buffer.from(bytes).toString('base64') };
}

async function generateMany(raw: unknown): Promise<GenerateBatchResult> {
  const r = parsePayload(
    raw,
    ['schemaVersion', 'rows', 'defaultTemplate', 'writeToOutput'],
    CARTELLI_CHANNELS.generateBatch,
  );
  if (!Array.isArray(r['rows'])) {
    throw new CodesignError('rows must be an array', ERROR_CODES.IPC_BAD_INPUT);
  }
  const env = await runtimeEnv();
  const settings = resolveCartelliSettingsPaths(await env.store.readSettings());
  const defaultTemplate =
    typeof r['defaultTemplate'] === 'string' ? r['defaultTemplate'] : undefined;
  const results = await generateBatch(
    {
      rows: r['rows'] as BatchRow[],
      writeToOutput: r['writeToOutput'] === true,
      ...(defaultTemplate !== undefined ? { defaultTemplate } : {}),
    },
    {
      store: env.store,
      paths: { cacheDir: env.cacheDir, outputFolder: settings['output_folder'] ?? '' },
      logger,
    },
  );
  return { schemaVersion: CARTELLI_IPC_VERSION, results };
}

function promptConfigFromSettings(settings: Record<string, string>):
  | {
      systemPrompt?: string;
      categoryGuidelines?: string;
    }
  | undefined {
  const raw = settings['ai_prompt'];
  if (raw === undefined || raw.trim().length === 0) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const systemPrompt = parsed['systemPrompt'];
    const categoryGuidelines = parsed['categoryGuidelines'];
    return {
      ...(typeof systemPrompt === 'string' && systemPrompt.trim().length > 0
        ? { systemPrompt }
        : {}),
      ...(typeof categoryGuidelines === 'string' && categoryGuidelines.trim().length > 0
        ? { categoryGuidelines }
        : {}),
    };
  } catch {
    return undefined;
  }
}

async function describeProduct(raw: unknown): Promise<DescribeResult> {
  const r = parsePayload(raw, ['schemaVersion', 'code'], CARTELLI_CHANNELS.describe);
  const code = asString(r['code'], 'code').trim();
  if (code.length === 0) {
    throw new CodesignError('code must be a non-empty string', ERROR_CODES.IPC_BAD_INPUT);
  }
  const env = await runtimeEnv();
  const settings = await env.store.readSettings();
  const promptConfig = promptConfigFromSettings(settings);
  const result = await generateDescription(code, {
    store: env.store,
    settings,
    ...(promptConfig !== undefined ? { promptConfig } : {}),
    callLlm: async ({ prompt, schema }) => {
      const cfg = getCachedConfig();
      if (cfg === null) {
        throw new CodesignError(
          'Configura un provider AI prima di generare descrizioni.',
          ERROR_CODES.CONFIG_MISSING,
        );
      }
      const modelOverride = (settings['ai_model'] ?? '').trim();
      const modelId = modelOverride.length > 0 ? modelOverride : cfg.activeModel.trim();
      if (modelId.length === 0 || cfg.activeProvider.length === 0) {
        throw new CodesignError(
          'Configura un provider AI prima di generare descrizioni.',
          ERROR_CODES.CONFIG_MISSING,
        );
      }
      const active = resolveActiveModel(cfg, {
        provider: cfg.activeProvider,
        modelId,
      });
      const apiKey = await resolveCredentialForProvider(
        active.model.provider,
        active.allowKeyless,
        {
          getCodexAccessToken: () => getCodexTokenStore().getValidAccessToken(),
          getApiKeyForProvider,
          hasApiKeyForProvider,
        },
      );
      const messages: ChatMessage[] = [
        {
          role: 'system',
          content: `Rispondi solo con JSON valido conforme a questo schema: ${JSON.stringify(schema)}`,
        },
        { role: 'user', content: prompt },
      ];
      const completion = await complete(active.model, messages, {
        apiKey,
        ...(active.baseUrl !== null ? { baseUrl: active.baseUrl } : {}),
        wire: active.wire,
        ...(active.httpHeaders !== undefined ? { httpHeaders: active.httpHeaders } : {}),
        ...(active.reasoningLevel !== undefined ? { reasoning: active.reasoningLevel } : {}),
        ...(active.allowKeyless ? { allowKeyless: true } : {}),
        maxTokens: 900,
      });
      return completion.content;
    },
  });
  return { schemaVersion: CARTELLI_IPC_VERSION, code, ...result };
}

async function exportZip(raw: unknown): Promise<ReadFileResult> {
  const items = parseExportItems(raw, CARTELLI_CHANNELS.exportZip);
  const zip = new JSZip();
  for (const item of items)
    zip.file(`${safeName(item.name)}.pdf`, Buffer.from(item.pdfBase64, 'base64'));
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    schemaVersion: CARTELLI_IPC_VERSION,
    bytesBase64: Buffer.from(bytes).toString('base64'),
  };
}

async function exportMerged(raw: unknown): Promise<ReadFileResult> {
  const items = parseExportItems(raw, CARTELLI_CHANNELS.exportMerged);
  const merged = await PDFDocument.create();
  for (const item of items) {
    const source = await PDFDocument.load(Buffer.from(item.pdfBase64, 'base64'));
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  return {
    schemaVersion: CARTELLI_IPC_VERSION,
    bytesBase64: Buffer.from(await merged.save()).toString('base64'),
  };
}

function parseExportItems(raw: unknown, context: string): ExportItem[] {
  const r = parsePayload(raw, ['schemaVersion', 'items'], context);
  if (!Array.isArray(r['items'])) {
    throw new CodesignError('items must be an array', ERROR_CODES.IPC_BAD_INPUT);
  }
  return r['items'] as ExportItem[];
}

function safeName(value: string): string {
  return basename(value || 'cartello').replace(/[^\w.-]/gu, '_');
}

async function readAsset(raw: unknown): Promise<ReadFileResult> {
  const r = parsePayload(raw, ['schemaVersion', 'path'], CARTELLI_CHANNELS.readAsset);
  const env = await runtimeEnv();
  const settings = resolveCartelliSettingsPaths(await env.store.readSettings());
  // Also allow the folders that hold price/rate block backgrounds, so the editor
  // canvas can render those PNGs (paths come from the app's own catalog, not the
  // renderer, so this stays scoped to app-known locations).
  const [priceBlocks, rateBlocks] = await Promise.all([
    env.store.readAll('price_blocks'),
    env.store.readAll('rate_blocks'),
  ]);
  const blockDirs = [...priceBlocks, ...rateBlocks]
    .map((block) => String(block['background_png_path'] ?? '').trim())
    .filter((value) => value.length > 0)
    .map((value) => dirname(resolveCartelliPath(value)));
  const safePath = await assertCartelliAssetAllowed(
    resolveCartelliPath(asString(r['path'], 'path')),
    [
      env.uploadsDir,
      env.cacheDir,
      settings['logos_folder'] ?? '',
      settings['images_folder'] ?? '',
      settings['fonts_folder'] ?? '',
      settings['output_folder'] ?? '',
      ...blockDirs,
    ],
  );
  return {
    schemaVersion: CARTELLI_IPC_VERSION,
    bytesBase64: (await readFile(safePath)).toString('base64'),
  };
}

async function readFont(raw: unknown): Promise<ReadFileResult> {
  const r = parsePayload(raw, ['schemaVersion', 'name'], CARTELLI_CHANNELS.readFont);
  const env = await runtimeEnv();
  const settings = resolveCartelliSettingsPaths(await env.store.readSettings());
  const fonts = await listFontFiles(settings['fonts_folder'] ?? '');
  const path = fonts.get(asString(r['name'], 'name'));
  if (path === undefined) {
    throw new CodesignError('Font not found', ERROR_CODES.IPC_NOT_FOUND);
  }
  return {
    schemaVersion: CARTELLI_IPC_VERSION,
    bytesBase64: (await readFile(path)).toString('base64'),
  };
}

async function listFontFiles(folder: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  async function walk(dir: string): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry);
      const info = await stat(path);
      if (info.isDirectory()) await walk(path);
      else if (/\.(ttf|otf)$/iu.test(entry)) out.set(entry.replace(/\.[^.]+$/u, ''), path);
    }
  }
  if (folder.length > 0) await walk(folder);
  return out;
}

async function uploadImage(raw: unknown): Promise<{ schemaVersion: number; path: string }> {
  const r = parsePayload(
    raw,
    ['schemaVersion', 'filename', 'contentBase64'],
    CARTELLI_CHANNELS.uploadImage,
  );
  const env = await runtimeEnv();
  await mkdir(env.uploadsDir, { recursive: true });
  const filename = `${Date.now()}_${safeName(asString(r['filename'], 'filename') || 'image')}`;
  const path = join(env.uploadsDir, filename);
  await writeFile(path, Buffer.from(asString(r['contentBase64'], 'contentBase64'), 'base64'));
  return { schemaVersion: CARTELLI_IPC_VERSION, path };
}

async function savePdfs(raw: unknown): Promise<SavePdfsResult> {
  const items = parseExportItems(raw, CARTELLI_CHANNELS.savePdfs);
  const env = await runtimeEnv();
  const settings = resolveCartelliSettingsPaths(await env.store.readSettings());
  const folder = settings['output_folder'] ?? '';
  if (folder.length === 0) {
    throw new CodesignError('Cartella output non configurata', ERROR_CODES.IPC_BAD_INPUT);
  }
  let saved = 0;
  for (const item of items) {
    await writeFile(
      join(folder, `${safeName(item.name)}.pdf`),
      Buffer.from(item.pdfBase64, 'base64'),
    );
    saved += 1;
  }
  return { schemaVersion: CARTELLI_IPC_VERSION, saved, folder };
}

async function saveTemplate(raw: unknown): Promise<SavedIdResult> {
  const r = parsePayload(raw, ['schemaVersion', 'template'], CARTELLI_CHANNELS.saveTemplate);
  const env = await runtimeEnv();
  const template = asObjectField(r['template'], 'template') as Partial<TemplateRecord>;
  const id =
    typeof template.id === 'number' ? template.id : await nextNumericId(env.store, 'templates');
  await env.store.writeRecord('templates', String(id), { ...template, id });
  return { schemaVersion: CARTELLI_IPC_VERSION, id };
}

async function saveBollino(raw: unknown): Promise<SavedIdResult> {
  const r = parsePayload(raw, ['schemaVersion', 'bollino'], CARTELLI_CHANNELS.saveBollino);
  const env = await runtimeEnv();
  const bollino = asObjectField(r['bollino'], 'bollino') as Partial<BollinoRecord>;
  const id =
    typeof bollino.id === 'number' ? bollino.id : await nextNumericId(env.store, 'bollini');
  await env.store.writeRecord('bollini', String(id), { ...bollino, id });
  return { schemaVersion: CARTELLI_IPC_VERSION, id };
}

async function saveBlock(
  raw: unknown,
  context: string,
  field: 'block',
  dir: 'price_blocks' | 'rate_blocks',
): Promise<OkResult> {
  const r = parsePayload(raw, ['schemaVersion', field], context);
  const block = asObjectField(r[field], field);
  await (await runtimeEnv()).store.writeRecord(dir, asString(block['keyword'], 'keyword'), block);
  return ok();
}

async function setSetting(raw: unknown): Promise<OkResult> {
  const r = parsePayload(raw, ['schemaVersion', 'key', 'value'], CARTELLI_CHANNELS.setSetting);
  const env = await runtimeEnv();
  const settings = await env.store.readSettings();
  settings[asString(r['key'], 'key')] = asString(r['value'], 'value');
  await env.store.writeSettings(settings);
  invalidateCartelliRuntimeCache(env.store);
  return ok();
}

async function setStoreRoot(
  raw: unknown,
): Promise<{ schemaVersion: number; root: string; isDefault: boolean }> {
  const r = parsePayload(raw, ['schemaVersion', 'root'], CARTELLI_CHANNELS.setStoreRoot);
  const root = resolveCartelliPath(asString(r['root'], 'root')).trim();
  const current = await readConfig();
  const next = {
    version: 3 as const,
    activeProvider: current?.activeProvider ?? '',
    activeModel: current?.activeModel ?? '',
    secrets: current?.secrets ?? {},
    providers: current?.providers ?? {},
    ...(current?.designSystem !== undefined ? { designSystem: current.designSystem } : {}),
    ...(current?.imageGeneration !== undefined ? { imageGeneration: current.imageGeneration } : {}),
    ...(root.length > 0 ? { cartelliStoreRoot: root } : {}),
  };
  const nextConfig = hydrateConfig(next);
  await writeConfig(nextConfig);
  setCachedConfig(nextConfig);
  resetRuntimeEnv();
  return getStoreRootResult();
}

async function migrateDatabase(raw: unknown): Promise<MigrateDbResult> {
  const r = parsePayload(raw, ['schemaVersion', 'dbPath'], CARTELLI_CHANNELS.migrateDb);
  const dbPath = resolveCartelliPath(asString(r['dbPath'], 'dbPath')).trim();
  if (dbPath.length === 0) {
    throw new CodesignError('dbPath must be a non-empty string', ERROR_CODES.IPC_BAD_INPUT);
  }
  const env = await runtimeEnv();
  const counts = await migrateDbToStore(dbPath, env.storeRoot);
  invalidateCartelliRuntimeCache(env.store);
  return { schemaVersion: CARTELLI_IPC_VERSION, counts };
}

async function setSettingsBatch(raw: unknown): Promise<OkResult> {
  const r = parsePayload(raw, ['schemaVersion', 'settings'], CARTELLI_CHANNELS.setSettingsBatch);
  const env = await runtimeEnv();
  const settings = { ...(await env.store.readSettings()) };
  const patch = asObjectField(r['settings'], 'settings');
  for (const [key, value] of Object.entries(patch)) settings[key] = String(value ?? '');
  await env.store.writeSettings(settings);
  invalidateCartelliRuntimeCache(env.store);
  return ok();
}

async function saveArticleMemory(raw: unknown): Promise<OkResult> {
  const r = parsePayload(raw, ['schemaVersion', 'memory'], CARTELLI_CHANNELS.saveArticleMemory);
  const memory = asObjectField(r['memory'], 'memory');
  const key = `${asString(memory['codice_prodotto'], 'codice_prodotto')}__${String(memory['template_id'])}`;
  await (await runtimeEnv()).store.writeRecord('article_memory', key, memory);
  return ok();
}

async function deleteRecord(
  raw: unknown,
  context: string,
  dir: 'templates' | 'bollini',
): Promise<OkResult> {
  const r = parsePayload(raw, ['schemaVersion', 'id'], context);
  await (await runtimeEnv()).store.deleteRecord(dir, String(r['id']));
  return ok();
}

async function deleteBlock(
  raw: unknown,
  context: string,
  dir: 'price_blocks' | 'rate_blocks',
): Promise<OkResult> {
  const r = parsePayload(raw, ['schemaVersion', 'keyword'], context);
  await (await runtimeEnv()).store.deleteRecord(dir, asString(r['keyword'], 'keyword'));
  return ok();
}

export function registerCartelliIpc(): void {
  ipcMain.handle(CARTELLI_CHANNELS.bootstrap, () => bootstrap());
  ipcMain.handle(CARTELLI_CHANNELS.saveTemplate, (_e, raw) => saveTemplate(raw));
  ipcMain.handle(CARTELLI_CHANNELS.deleteTemplate, (_e, raw) =>
    deleteRecord(raw, CARTELLI_CHANNELS.deleteTemplate, 'templates'),
  );
  ipcMain.handle(CARTELLI_CHANNELS.saveBollino, (_e, raw) => saveBollino(raw));
  ipcMain.handle(CARTELLI_CHANNELS.deleteBollino, (_e, raw) =>
    deleteRecord(raw, CARTELLI_CHANNELS.deleteBollino, 'bollini'),
  );
  ipcMain.handle(CARTELLI_CHANNELS.savePriceBlock, (_e, raw) =>
    saveBlock(raw, CARTELLI_CHANNELS.savePriceBlock, 'block', 'price_blocks'),
  );
  ipcMain.handle(CARTELLI_CHANNELS.deletePriceBlock, (_e, raw) =>
    deleteBlock(raw, CARTELLI_CHANNELS.deletePriceBlock, 'price_blocks'),
  );
  ipcMain.handle(CARTELLI_CHANNELS.saveRateBlock, (_e, raw) =>
    saveBlock(raw, CARTELLI_CHANNELS.saveRateBlock, 'block', 'rate_blocks'),
  );
  ipcMain.handle(CARTELLI_CHANNELS.deleteRateBlock, (_e, raw) =>
    deleteBlock(raw, CARTELLI_CHANNELS.deleteRateBlock, 'rate_blocks'),
  );
  ipcMain.handle(CARTELLI_CHANNELS.setSetting, (_e, raw) => setSetting(raw));
  ipcMain.handle(CARTELLI_CHANNELS.setSettingsBatch, (_e, raw) => setSettingsBatch(raw));
  ipcMain.handle(CARTELLI_CHANNELS.saveArticleMemory, (_e, raw) => saveArticleMemory(raw));
  ipcMain.handle(CARTELLI_CHANNELS.describe, (_e, raw) => describeProduct(raw));
  ipcMain.handle(CARTELLI_CHANNELS.generate, (_e, raw) => generateOne(raw));
  ipcMain.handle(CARTELLI_CHANNELS.generateBatch, (_e, raw) => generateMany(raw));
  ipcMain.handle(CARTELLI_CHANNELS.importRows, (_e, raw) => importFile(raw));
  ipcMain.handle(CARTELLI_CHANNELS.masterImport, (_e, raw) => masterImport(raw));
  ipcMain.handle(CARTELLI_CHANNELS.exportZip, (_e, raw) => exportZip(raw));
  ipcMain.handle(CARTELLI_CHANNELS.exportMerged, (_e, raw) => exportMerged(raw));
  ipcMain.handle(CARTELLI_CHANNELS.readAsset, (_e, raw) => readAsset(raw));
  ipcMain.handle(CARTELLI_CHANNELS.readFont, (_e, raw) => readFont(raw));
  ipcMain.handle(CARTELLI_CHANNELS.uploadImage, (_e, raw) => uploadImage(raw));
  ipcMain.handle(CARTELLI_CHANNELS.savePdfs, (_e, raw) => savePdfs(raw));
  ipcMain.handle(CARTELLI_CHANNELS.getStoreRoot, (_e, raw) => getStoreRoot(raw));
  ipcMain.handle(CARTELLI_CHANNELS.setStoreRoot, (_e, raw) => setStoreRoot(raw));
  ipcMain.handle(CARTELLI_CHANNELS.migrateDb, (_e, raw) => migrateDatabase(raw));
}
