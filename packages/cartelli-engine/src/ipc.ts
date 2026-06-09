// Cartelli IPC contract — the versioned channel names and request/response shapes
// shared by the Electron main process (handlers) and the renderer (preload client).
// Ported from the Express server surface of the standalone app. Keeping the contract
// in one typed place lets both sides stay in lockstep and carries a schemaVersion.

import type { Article, Bollino, PriceBlock, RateBlock, Template, Zone } from './types';

export const CARTELLI_IPC_VERSION = 1;

export const CARTELLI_CHANNELS = {
  bootstrap: 'cartelli:v1:bootstrap',
  saveTemplate: 'cartelli:v1:template-save',
  deleteTemplate: 'cartelli:v1:template-delete',
  saveBollino: 'cartelli:v1:bollino-save',
  deleteBollino: 'cartelli:v1:bollino-delete',
  savePriceBlock: 'cartelli:v1:price-block-save',
  deletePriceBlock: 'cartelli:v1:price-block-delete',
  saveRateBlock: 'cartelli:v1:rate-block-save',
  deleteRateBlock: 'cartelli:v1:rate-block-delete',
  setSetting: 'cartelli:v1:setting-set',
  setSettingsBatch: 'cartelli:v1:settings-batch',
  saveArticleMemory: 'cartelli:v1:article-memory-save',
  describe: 'cartelli:v1:describe',
  generate: 'cartelli:v1:generate',
  generateBatch: 'cartelli:v1:generate-batch',
  importRows: 'cartelli:v1:import',
  masterImport: 'cartelli:v1:master-import',
  exportZip: 'cartelli:v1:export-zip',
  exportMerged: 'cartelli:v1:export-merged',
  readAsset: 'cartelli:v1:asset-read',
  readFont: 'cartelli:v1:font-read',
  uploadImage: 'cartelli:v1:upload-image',
  savePdfs: 'cartelli:v1:save-pdfs',
  getStoreRoot: 'cartelli:v1:store-root-get',
  setStoreRoot: 'cartelli:v1:store-root-set',
  migrateDb: 'cartelli:v1:migrate-db',
} as const;

export type CartelliChannel = (typeof CARTELLI_CHANNELS)[keyof typeof CARTELLI_CHANNELS];

// ── Records (catalog rows = engine shapes + persistence metadata) ───────────────
export interface TemplateRecord extends Template {
  id: number;
  name: string;
  description?: string;
}
export interface PriceBlockRecord extends PriceBlock {
  keyword: string;
}
export interface RateBlockRecord extends RateBlock {
  keyword: string;
}
export interface BollinoRecord extends Bollino {
  id: number;
  name: string;
}
export interface ArticleMemoryInput {
  codice_prodotto: string;
  template_id: number;
  zones_override: Record<string, unknown>;
  confirmed: boolean;
  image_path?: string;
  logo_path?: string;
}

// ── Request / response payloads (every payload carries schemaVersion) ───────────
export interface WithSchema {
  schemaVersion: number;
}

export interface BootstrapResult extends WithSchema {
  templates: TemplateRecord[];
  priceBlocks: Record<string, PriceBlockRecord>;
  rateBlocks: Record<string, RateBlockRecord>;
  bollini: BollinoRecord[];
  settings: Record<string, string>;
  previewArticles: Article[];
  fontsAvailable: string[];
  aiPromptDefaults: { systemPrompt: string; categoryGuidelines: string };
}

export interface GenerateRequest extends WithSchema {
  template: Template;
  article: Article;
}
export interface GenerateResult extends WithSchema {
  pdfBase64: string;
}

export interface DescribeRequest extends WithSchema {
  code: string;
}
export interface DescribeResult extends WithSchema {
  code: string;
  description: string;
  flash: string;
  confidence: string;
  source_url: string;
}

export interface BatchRow extends Article {
  codice_prodotto?: string;
  layout?: string;
  titolo?: string;
}
export interface GenerateBatchRequest extends WithSchema {
  rows: BatchRow[];
  defaultTemplate?: string;
  writeToOutput?: boolean;
}
export interface BatchResultItem {
  codice: string;
  titolo: string;
  template: string;
  pdfBase64: string;
  savedPath: string | null;
}
export interface GenerateBatchResult extends WithSchema {
  results: BatchResultItem[];
}

export interface FileImportRequest extends WithSchema {
  filename: string;
  contentBase64: string;
}
export interface ImportRowsResult extends WithSchema {
  rows: Article[];
  columns: string[];
}
export interface MasterImportResult extends WithSchema {
  count: number;
}

export interface ExportItem {
  name: string;
  pdfBase64: string;
}
export interface ExportRequest extends WithSchema {
  items: ExportItem[];
}

export interface SaveSettingRequest extends WithSchema {
  key: string;
  value: string;
}
export interface SaveSettingsBatchRequest extends WithSchema {
  settings: Record<string, string>;
}

export interface SaveTemplateRequest extends WithSchema {
  template: Partial<TemplateRecord> & { zones: Zone[] };
}
export interface SavePriceBlockRequest extends WithSchema {
  block: PriceBlockRecord;
}
export interface SaveRateBlockRequest extends WithSchema {
  block: RateBlockRecord;
}
export interface SaveBollinoRequest extends WithSchema {
  bollino: Partial<BollinoRecord> & { name: string };
}
export interface SaveArticleMemoryRequest extends WithSchema {
  memory: ArticleMemoryInput;
}

export interface ReadAssetRequest extends WithSchema {
  path: string;
}
export interface ReadFileResult extends WithSchema {
  bytesBase64: string;
}
export interface ReadFontRequest extends WithSchema {
  name: string;
}
export interface UploadImageRequest extends FileImportRequest {}
export interface UploadImageResult extends WithSchema {
  path: string;
}
export interface SavePdfsResult extends WithSchema {
  saved: number;
  folder: string;
}
export interface StoreRootResult extends WithSchema {
  root: string;
  isDefault: boolean;
}
export interface SetStoreRootRequest extends WithSchema {
  root: string;
}
export interface MigrateDbRequest extends WithSchema {
  dbPath: string;
}
export interface MigrateDbResult extends WithSchema {
  counts: {
    templates: number;
    priceBlocks: number;
    rateBlocks: number;
    bollini: number;
    masterProducts: number;
    articleMemory: number;
    settings: number;
  };
}
export interface SavedIdResult extends WithSchema {
  id: number;
}
export interface OkResult extends WithSchema {
  ok: true;
}
