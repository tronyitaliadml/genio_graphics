import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

export interface CartelliIoLogger {
  warn(message: string): void;
}

export interface ImageCacheOptions {
  logger?: CartelliIoLogger;
  timeoutMs?: number;
}

function cacheKey(value: string): string {
  return createHash('sha1').update(value).digest('hex').slice(0, 16);
}

function extFromUrl(url: string, contentType: string | null): string {
  const ext = extname(new URL(url).pathname).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return ext;
  if (contentType?.includes('png')) return '.png';
  if (contentType?.includes('jpeg') || contentType?.includes('jpg')) return '.jpg';
  if (contentType?.includes('webp')) return '.webp';
  if (contentType?.includes('gif')) return '.gif';
  return '.img';
}

function timeoutSignal(timeoutMs: number): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

export async function fetchImageCached(
  url: string,
  cacheDir: string,
  options: ImageCacheOptions = {},
): Promise<string | null> {
  if (!url?.startsWith('http')) return null;
  await mkdir(cacheDir, { recursive: true });
  const key = cacheKey(url);
  const existing = (await readdir(cacheDir)).find((file) => file.startsWith(`${key}.`));
  if (existing !== undefined) return join(cacheDir, existing);
  try {
    const response = await fetch(url, { signal: timeoutSignal(options.timeoutMs ?? 15_000) });
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const filePath = join(
      cacheDir,
      `${key}${extFromUrl(url, response.headers.get('content-type'))}`,
    );
    await writeFile(filePath, bytes);
    return filePath;
  } catch (error) {
    options.logger?.warn(`download immagine fallito: ${url} -> ${String(error)}`);
    return null;
  }
}

export async function removeBg(
  inputPath: string,
  apiKeys: readonly string[],
  cacheDir: string,
  options: ImageCacheOptions = {},
): Promise<string> {
  if (!inputPath || apiKeys.length === 0) return inputPath;
  let bytes: Uint8Array;
  try {
    bytes = await readFile(inputPath);
  } catch {
    return inputPath;
  }
  await mkdir(cacheDir, { recursive: true });
  const outPath = join(cacheDir, `${cacheKey(inputPath)}-nobg.png`);
  if (existsSync(outPath)) return outPath;
  for (const apiKey of apiKeys) {
    try {
      const form = new FormData();
      const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      form.append('image_file', new Blob([body as ArrayBuffer]), 'image.png');
      form.append('size', 'auto');
      const response = await fetch('https://api.remove.bg/v1.0/removebg', {
        method: 'POST',
        headers: { 'X-Api-Key': apiKey.trim() },
        body: form,
        signal: timeoutSignal(options.timeoutMs ?? 30_000),
      });
      if (response.ok) {
        await writeFile(outPath, new Uint8Array(await response.arrayBuffer()));
        return outPath;
      }
      if (response.status === 402 || response.status === 429) continue;
    } catch {}
  }
  return inputPath;
}

export async function prefetchImages(
  urls: readonly string[],
  cacheDir: string,
  options: ImageCacheOptions = {},
): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const url of [...new Set(urls.filter((value) => value.trim().length > 0))]) {
    out[url] = await fetchImageCached(url, cacheDir, options);
  }
  return out;
}
