import { mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fetchImageCached, prefetchImages } from './images';

describe('fetchImageCached', () => {
  it('downloads an image once and reuses the cache path', async () => {
    const cacheDir = path.join(tmpdir(), `cartelli-images-${Date.now()}`);
    await mkdir(cacheDir, { recursive: true });
    const fetchMock = vi.fn(async () => {
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchImageCached('https://example.test/image', cacheDir);
    const second = await fetchImageCached('https://example.test/image', cacheDir);

    expect(first).toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(readFile(first ?? '')).resolves.toEqual(Buffer.from([1, 2, 3]));
    vi.unstubAllGlobals();
  });
});

describe('prefetchImages', () => {
  it('deduplicates URLs', async () => {
    const cacheDir = path.join(tmpdir(), `cartelli-images-${Date.now()}`);
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await prefetchImages(
      ['https://example.test/a.png', 'https://example.test/a.png'],
      cacheDir,
    );

    expect(Object.keys(result)).toEqual(['https://example.test/a.png']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
