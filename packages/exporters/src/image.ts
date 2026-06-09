import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifyRenderableSource } from '@open-codesign/runtime';
import { CodesignError, ERROR_CODES } from '@open-codesign/shared';
import type { ExportResult } from './index';
import { type BrowserWaitUntil, buildExportHtmlDocument } from './rendered-html';

export type ExportImageFormat = 'png' | 'jpeg';

export interface ExportImageOptions {
  /** Workspace-relative source path used to classify JSX vs TSX and anchor relative assets. */
  sourcePath?: string | undefined;
  /** Directory used to resolve relative HTML references. */
  assetBasePath?: string | undefined;
  /** Workspace/root directory used for root-relative references and containment. */
  assetRootPath?: string | undefined;
  /** Override the discovered Chrome binary path. Useful for tests / CI. */
  chromePath?: string;
  /** Screenshot format. Defaults to png. */
  format?: ExportImageFormat;
  /** Viewport used for layout before capturing. Defaults to 1280x800. */
  viewport?: { width: number; height: number };
  /** Raster scale multiplier. Defaults to 3 for print/social quality exports. */
  scale?: number;
  /** Capture the whole rendered document. Defaults to true. */
  fullPage?: boolean;
  /** Crop to the rendered design root when one is detectable. Defaults to true. */
  cropToContent?: boolean;
  /** JPEG quality, 0-100. Defaults to 92. Ignored for PNG. */
  quality?: number;
  /** Puppeteer navigation wait strategy. Defaults to load. */
  waitUntil?: BrowserWaitUntil;
  /** setContent timeout in milliseconds. Defaults to 45 seconds. */
  renderTimeoutMs?: number;
  /** Extra delay after fonts/layout settle, useful for lazy UI. Defaults to 0. */
  settleMs?: number;
  /** Max time to wait for JSX/TSX to mount visible content before capture. */
  renderReadyTimeoutMs?: number;
  /** Inline local src/href/url() references as data URIs when assetBasePath is set. */
  inlineLocalAssets?: boolean;
  /** Inject Tailwind CDN into standalone HTML before browser rendering. Defaults to true. */
  injectTailwind?: boolean;
}

const DEFAULT_VIEWPORT = { width: 1280, height: 800 } as const;
const DEFAULT_SETTLE_MS = 900;
const DEFAULT_RENDER_READY_TIMEOUT_MS = 10_000;
const DEFAULT_CAPTURE_SCALE = 3;
const DEFAULT_JPEG_QUALITY = 98;

export async function exportImage(
  artifactSource: string,
  destinationPath: string,
  opts: ExportImageOptions = {},
): Promise<ExportResult> {
  const fs = await import('node:fs/promises');
  const { findSystemChrome } = await import('./chrome-discovery');
  const puppeteer = (await import('puppeteer-core')).default;

  const format = opts.format ?? 'png';
  const executablePath = opts.chromePath ?? (await findSystemChrome());

  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  const userDataDir = await mkdtemp(join(tmpdir(), 'codesign-image-'));
  try {
    browser = await puppeteer.launch({
      executablePath,
      headless: true,
      userDataDir,
      args: [
        '--headless=new',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
      ],
    });
    const page = await browser.newPage();
    await page.setViewport({
      ...(opts.viewport ?? DEFAULT_VIEWPORT),
      deviceScaleFactor: clampCaptureScale(opts.scale),
    });
    const exportHtml = await buildExportHtmlDocument(artifactSource, opts);
    const loadOptions = {
      waitUntil: opts.waitUntil ?? 'load',
      timeout: opts.renderTimeoutMs ?? 45_000,
    } as const;
    if (opts.assetBasePath || opts.assetRootPath) {
      const renderFilePath = join(userDataDir, 'export.html');
      await writeFile(renderFilePath, exportHtml, 'utf8');
      await page.goto(pathToFileURL(renderFilePath).href, loadOptions);
    } else {
      await page.setContent(exportHtml, loadOptions);
    }
    await page.evaluate('document.fonts?.ready ?? Promise.resolve()');
    if (shouldWaitForRuntimeMount(artifactSource, opts.sourcePath)) {
      await page.waitForFunction(WAIT_FOR_RENDER_READY_SCRIPT, {
        timeout: opts.renderReadyTimeoutMs ?? DEFAULT_RENDER_READY_TIMEOUT_MS,
      });
    }
    await page.evaluate(WAIT_FOR_LOCAL_STYLESHEETS_SCRIPT);
    await page.evaluate(WAIT_FOR_IMAGES_SCRIPT);
    const settleMs = opts.settleMs ?? DEFAULT_SETTLE_MS;
    if (settleMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, settleMs));
    }

    const clip =
      opts.cropToContent === false || opts.fullPage === false
        ? null
        : await page.evaluate(FIND_CONTENT_CLIP_SCRIPT);
    const screenshot = await page.screenshot({
      type: format,
      ...(isContentClip(clip) ? { clip } : { fullPage: opts.fullPage ?? true }),
      ...(format === 'jpeg' ? { quality: clampJpegQuality(opts.quality) } : {}),
    });

    await fs.writeFile(destinationPath, screenshot);
    const stat = await fs.stat(destinationPath);
    return { bytes: stat.size, path: destinationPath };
  } catch (err) {
    if (err instanceof CodesignError) throw err;
    throw new CodesignError(
      `Image export failed: ${err instanceof Error ? err.message : String(err)}`,
      ERROR_CODES.EXPORTER_IMAGE_FAILED,
      { cause: err },
    );
  } finally {
    if (browser) await browser.close();
    try {
      await rm(userDataDir, { recursive: true, force: true });
    } catch {
      /* noop */
    }
  }
}

const WAIT_FOR_IMAGES_SCRIPT = `Promise.all(Array.from(document.images).map((img) => {
  if (img.complete) return Promise.resolve();
  return new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  });
}))`;

const WAIT_FOR_RENDER_READY_SCRIPT = `() => {
  const candidates = Array.from(document.querySelectorAll('.newsletter, [data-export-root], .page-shell, main, article, section, img, svg, canvas, #root > *'));
  for (const el of candidates) {
    const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!rect || rect.width < 20 || rect.height < 20) continue;
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
    if (el.tagName === 'IMG') return el.complete !== false && el.naturalWidth > 0;
    if ((el.textContent || '').trim().length > 0) return true;
    if (el.querySelector && el.querySelector('img, svg, canvas')) return true;
  }
  return (document.body?.innerText ?? '').trim().length > 0;
}`;

const WAIT_FOR_LOCAL_STYLESHEETS_SCRIPT = `Promise.all(Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((link) => {
  const href = link.href || '';
  if (!href.startsWith('file:')) return Promise.resolve();
  if (link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, 5000);
    const done = () => {
      clearTimeout(timeout);
      resolve();
    };
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
  });
}))`;

const FIND_CONTENT_CLIP_SCRIPT = `(() => {
  const viewportWidth = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
  const selectors = [
    '[data-export-root]',
    '.newsletter',
    '.design-root',
    '.canvas',
    '.poster',
    '.flyer',
    '.page',
    'article',
    'main > article',
    '#root article',
    '#root > *'
  ];
  const seen = new Set();
  const candidates = [];
  for (const selector of selectors) {
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (seen.has(el)) continue;
      seen.add(el);
      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const className = typeof el.className === 'string' ? el.className.toLowerCase() : '';
      const explicit =
        el.hasAttribute('data-export-root') ||
        className.includes('newsletter') ||
        className.includes('poster') ||
        className.includes('flyer');
      const fullViewportPenalty = rect.width >= viewportWidth * 0.96 ? 2000 : 0;
      const contentScore = Math.min(rect.height, 4000) + (explicit ? 5000 : 0) - fullViewportPenalty;
      candidates.push({ el, rect, contentScore });
    }
  }
  candidates.sort((a, b) => b.contentScore - a.contentScore);
  for (const { rect } of candidates) {
    const x = Math.max(0, Math.floor(rect.left + window.scrollX));
    const y = Math.max(0, Math.floor(rect.top + window.scrollY));
    const width = Math.ceil(rect.width);
    const height = Math.ceil(rect.height);
    if (width > 0 && height > 0) return { x, y, width, height };
  }
  return null;
})()`;

function shouldWaitForRuntimeMount(source: string, sourcePath: string | undefined): boolean {
  const kind = classifyRenderableSource(source, sourcePath);
  return kind === 'jsx' || kind === 'tsx';
}

function isContentClip(
  value: unknown,
): value is { x: number; y: number; width: number; height: number } {
  if (value === null || typeof value !== 'object') return false;
  const clip = value as Record<string, unknown>;
  return (
    typeof clip['x'] === 'number' &&
    typeof clip['y'] === 'number' &&
    typeof clip['width'] === 'number' &&
    typeof clip['height'] === 'number' &&
    Number.isFinite(clip['x']) &&
    Number.isFinite(clip['y']) &&
    Number.isFinite(clip['width']) &&
    Number.isFinite(clip['height']) &&
    clip['width'] > 0 &&
    clip['height'] > 0
  );
}

function clampJpegQuality(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_JPEG_QUALITY;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function clampCaptureScale(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_CAPTURE_SCALE;
  return Math.max(1, Math.min(4, Math.round(value)));
}
