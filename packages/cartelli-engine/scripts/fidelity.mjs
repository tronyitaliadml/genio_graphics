import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { generate } from '../src/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const engineRoot = resolve(here, '..');
const repoRoot = resolve(engineRoot, '..', '..');
const phase1Root = resolve(repoRoot, '..', 'phase1-poc');
const phase2Root = resolve(repoRoot, '..', 'phase2-poc');
const outRoot = resolve(engineRoot, '.fidelity');
const standardFontDataUrl = new URL(
  '../../../node_modules/pdfjs-dist/standard_fonts/',
  import.meta.url,
).href;
// compare.py historically printed two decimals: the worst accepted baseline is
// 0.031055986..., displayed as 0.03%.
const threshold = Number(process.env['CARTELLI_FIDELITY_THRESHOLD'] ?? '0.0311');
const renderer = process.env['CARTELLI_FIDELITY_RENDERER'] ?? 'pymupdf';

function writeLine(message = '') {
  process.stdout.write(`${message}\n`);
}

function parseArgs() {
  return {
    phase1: process.argv.includes('--phase1') || !process.argv.includes('--phase2'),
    phase2: process.argv.includes('--phase2') || process.argv.includes('--all'),
    keep: process.argv.includes('--keep'),
  };
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf-8'));
}

async function readMaybe(path) {
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

function nodeIO() {
  return {
    readFile: (path) => readMaybe(path),
  };
}

function makeLoadFont(fontMap) {
  return (name) => {
    const path = fontMap?.[name];
    return typeof path === 'string' ? readMaybe(path) : null;
  };
}

async function renderPdfPageToPng(pdfBytes, pngPath, scale = 150 / 72) {
  if (renderer !== 'pdfjs') {
    try {
      await renderPdfPageToPngWithPyMuPDF(pdfBytes, pngPath);
      return await readFile(pngPath);
    } catch (error) {
      if (renderer === 'pymupdf') throw error;
      writeLine(`PyMuPDF non disponibile, fallback pdf.js: ${error.message}`);
    }
  }
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    disableFontFace: true,
    standardFontDataUrl,
    useSystemFonts: false,
  });
  const doc = await loadingTask.promise;
  try {
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext('2d');
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const pngBytes = await canvas.encode('png');
    await writeFile(pngPath, pngBytes);
    return pngBytes;
  } finally {
    await loadingTask.destroy();
  }
}

async function renderPdfPageToPngWithPyMuPDF(pdfBytes, pngPath) {
  const pdfPath = pngPath.replace(/\.png$/iu, '.pdf');
  await writeFile(pdfPath, pdfBytes);
  const code = [
    'import fitz, sys',
    'doc = fitz.open(sys.argv[1])',
    'page = doc[0]',
    'pix = page.get_pixmap(matrix=fitz.Matrix(150/72, 150/72))',
    'pix.save(sys.argv[2])',
    'doc.close()',
  ].join('\n');
  await new Promise((resolvePromise, reject) => {
    const child = spawn('python', ['-c', code, pdfPath, pngPath], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('close', (codeValue) => {
      if (codeValue === 0) resolvePromise();
      else reject(new Error(stderr.trim() || `PyMuPDF exited with ${codeValue}`));
    });
  });
}

async function pngToImageData(path) {
  const image = await loadImage(path);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return {
    width: image.width,
    height: image.height,
    data: context.getImageData(0, 0, image.width, image.height).data,
  };
}

function compareImages(ref, cand) {
  const width = Math.min(ref.width, cand.width);
  const height = Math.min(ref.height, cand.height);
  let sum = 0;
  let divergent = 0;
  let max = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const refIndex = (y * ref.width + x) * 4;
      const candIndex = (y * cand.width + x) * 4;
      const dr = Math.abs(ref.data[refIndex] - cand.data[candIndex]);
      const dg = Math.abs(ref.data[refIndex + 1] - cand.data[candIndex + 1]);
      const db = Math.abs(ref.data[refIndex + 2] - cand.data[candIndex + 2]);
      const localMax = Math.max(dr, dg, db);
      max = Math.max(max, localMax);
      sum += dr + dg + db;
      if (dr + dg + db > 12) divergent += 1;
    }
  }
  const totalPixels = width * height;
  const missingPixels = Math.abs(ref.width * ref.height - cand.width * cand.height);
  return {
    meanDiff: sum / (totalPixels * 3),
    pixelDiffPercent: ((divergent + missingPixels) / Math.max(ref.width * ref.height, 1)) * 100,
    max,
  };
}

async function runCase(item) {
  const outDir = join(outRoot, item.group);
  await mkdir(outDir, { recursive: true });
  const pdfBytes = await generate(item.template, item.article, item.shared);
  const pdfPath = join(outDir, `cand_${item.name}.pdf`);
  const pngPath = join(outDir, `cand_${item.name}.png`);
  await writeFile(pdfPath, pdfBytes);
  await renderPdfPageToPng(pdfBytes, pngPath);
  const [ref, cand] = await Promise.all([pngToImageData(item.refPng), pngToImageData(pngPath)]);
  const diff = compareImages(ref, cand);
  return {
    ...item,
    ...diff,
    pdfPath,
    pngPath,
    passed: diff.pixelDiffPercent <= threshold,
  };
}

async function phase1Cases() {
  const data = await readJson(join(phase1Root, 'poc_data.json'));
  const shared = {
    price_blocks: data.price_blocks,
    rate_blocks: data.rate_blocks,
    bollini: data.bollini,
    io: nodeIO(),
    loadFont: makeLoadFont(data.font_map),
  };
  return data.cases.map((item) => ({
    group: 'phase1',
    name: item.name,
    template: data.templates[item.name],
    article: item.article,
    shared,
    refPng: join(phase1Root, `ref_${item.name}.png`),
  }));
}

async function phase2Cases() {
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    writeLine('phase2 saltata: node:sqlite non disponibile in questa versione Node.');
    return [];
  }
  const { DatabaseSync } = sqlite;
  const { importRows } = await import(pathToFileURL(join(phase2Root, 'importer.mjs')).href);
  const { normalizeZone } = await import(pathToFileURL(join(phase2Root, 'db.mjs')).href);
  const data = await readJson(join(phase1Root, 'poc_data.json'));
  const db = new DatabaseSync(join(phase2Root, 'work.db'));
  try {
    const templates = new Map(
      db
        .prepare('SELECT * FROM templates')
        .all()
        .map((row) => [
          row.name,
          {
            id: row.id,
            name: row.name,
            page_width_mm: row.page_width_mm,
            page_height_mm: row.page_height_mm,
            background_color: row.background_color,
            zones: JSON.parse(row.zones_json || '[]').map(normalizeZone),
          },
        ]),
    );
    const shared = {
      price_blocks: Object.fromEntries(
        db
          .prepare('SELECT * FROM price_blocks')
          .all()
          .map((row) => [row.keyword, row]),
      ),
      rate_blocks: Object.fromEntries(
        db
          .prepare('SELECT * FROM rate_blocks')
          .all()
          .map((row) => [row.keyword, row]),
      ),
      bollini: db.prepare('SELECT * FROM bollini').all(),
      io: nodeIO(),
      loadFont: makeLoadFont(data.font_map),
    };
    return importRows(join(phase2Root, 'test_import.csv')).flatMap((article) => {
      const code = String(article.codice_prodotto ?? '');
      const template =
        templates.get(String(article.layout ?? '').trim()) ?? templates.values().next().value;
      return template
        ? [
            {
              group: 'phase2',
              name: code,
              template,
              article,
              shared,
              refPng: join(phase2Root, `ref_${code}.png`),
            },
          ]
        : [];
    });
  } finally {
    db.close();
  }
}

async function main() {
  const args = parseArgs();
  const groups = [];
  if (args.phase1) groups.push(...(await phase1Cases()));
  if (args.phase2) groups.push(...(await phase2Cases()));
  if (groups.length === 0) throw new Error('Nessun caso fedelta selezionato.');
  await mkdir(outRoot, { recursive: true });

  writeLine(`Cartelli fidelity threshold: ${threshold.toFixed(3)}% pixel_div`);
  writeLine('caso                 mean_diff   pixel_div%   max   esito');
  writeLine('-----------------------------------------------------------');
  const results = [];
  for (const item of groups) {
    const result = await runCase(item);
    results.push(result);
    writeLine(
      `${`${result.group}/${result.name}`.padEnd(20)} ${result.meanDiff
        .toFixed(3)
        .padStart(9)} ${result.pixelDiffPercent.toFixed(3).padStart(11)}% ${String(
        result.max,
      ).padStart(5)}   ${result.passed ? 'OK' : 'FAIL'}`,
    );
  }
  writeLine('-----------------------------------------------------------');
  const worst = results.reduce((current, item) =>
    item.pixelDiffPercent > current.pixelDiffPercent ? item : current,
  );
  writeLine(`peggiore: ${worst.group}/${worst.name} ${worst.pixelDiffPercent.toFixed(3)}%`);
  if (!args.keep) {
    writeLine(`output: ${outRoot}`);
  }
  if (results.some((item) => !item.passed)) {
    process.exitCode = 1;
  }
}

await main();
