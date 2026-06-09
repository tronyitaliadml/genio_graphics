import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fakePngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const CHROME_TEST_TIMEOUT_MS = process.env['CI'] || process.platform === 'win32' ? 30_000 : 15_000;

const launchMock = vi.fn();
const newPageMock = vi.fn();
const setViewportMock = vi.fn();
const setContentMock = vi.fn();
const gotoMock = vi.fn();
const screenshotMock = vi.fn();
const closeMock = vi.fn();
const evaluateMock = vi.fn();
const waitForFunctionMock = vi.fn();
const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');

vi.mock('puppeteer-core', () => ({
  default: { launch: launchMock },
}));

vi.mock('./chrome-discovery', () => ({
  findSystemChrome: vi.fn(
    async () => '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ),
}));

let tempDir = '';

beforeAll(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'codesign-image-test-'));
  launchMock.mockResolvedValue({
    newPage: newPageMock,
    close: closeMock,
  });
  newPageMock.mockResolvedValue({
    setViewport: setViewportMock,
    setContent: setContentMock,
    goto: gotoMock,
    screenshot: screenshotMock,
    evaluate: evaluateMock,
    waitForFunction: waitForFunctionMock,
  });
  screenshotMock.mockResolvedValue(fakePngBytes);
  evaluateMock.mockResolvedValue(undefined);
});

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('exportImage', () => {
  it(
    'writes a full-page PNG via puppeteer-core against the discovered Chrome',
    async () => {
      const { exportImage } = await import('./image');
      const dest = join(tempDir, 'out.png');
      const result = await exportImage('<h1>hi</h1>', dest);

      expect(launchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          executablePath: expect.stringContaining('Chrome'),
          headless: true,
        }),
      );
      expect(setContentMock).toHaveBeenCalledWith(
        expect.stringContaining('<!doctype html>'),
        expect.objectContaining({ waitUntil: 'load' }),
      );
      expect(setViewportMock).toHaveBeenCalledWith(
        expect.objectContaining({ width: 1280, height: 800, deviceScaleFactor: 3 }),
      );
      expect(screenshotMock).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'png', fullPage: true }),
      );
      expect(evaluateMock).toHaveBeenCalledWith(expect.stringContaining('document.images'));
      expect(evaluateMock).toHaveBeenCalledWith(expect.stringContaining('link[rel="stylesheet"]'));
      expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function), 900);
      expect(closeMock).toHaveBeenCalled();
      expect(result.path).toBe(dest);
      expect(result.bytes).toBe(fakePngBytes.length);
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'crops image exports to a detected design root when present',
    async () => {
      evaluateMock.mockImplementation(async (script: string) =>
        script.includes("'.newsletter'") ? { x: 10, y: 24, width: 580, height: 1040 } : undefined,
      );
      screenshotMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('<main class="newsletter">ready</main>', join(tempDir, 'cropped.png'), {
        chromePath: '/tmp/fake-chrome',
      });

      expect(screenshotMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'png',
          clip: { x: 10, y: 24, width: 580, height: 1040 },
        }),
      );
      expect(evaluateMock).toHaveBeenCalledWith(expect.stringContaining('})()'));
      expect(screenshotMock.mock.calls[0]?.[0]).not.toHaveProperty('fullPage');
      evaluateMock.mockResolvedValue(undefined);
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'keeps full-page capture when content cropping is disabled',
    async () => {
      screenshotMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('<main class="newsletter">ready</main>', join(tempDir, 'fullpage.png'), {
        chromePath: '/tmp/fake-chrome',
        cropToContent: false,
      });

      expect(screenshotMock).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'png', fullPage: true }),
      );
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'waits for JSX runtime content to mount before capturing',
    async () => {
      waitForFunctionMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('function App(){ return <main>ready</main>; }', join(tempDir, 'jsx.png'), {
        chromePath: '/tmp/fake-chrome',
        sourcePath: 'App.jsx',
      });

      expect(waitForFunctionMock).toHaveBeenCalledWith(
        expect.stringContaining('[data-export-root]'),
        expect.objectContaining({ timeout: 10_000 }),
      );
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'does not require a runtime mount wait for plain HTML exports',
    async () => {
      waitForFunctionMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('<main>ready</main>', join(tempDir, 'html.png'), {
        chromePath: '/tmp/fake-chrome',
        sourcePath: 'index.html',
      });

      expect(waitForFunctionMock).not.toHaveBeenCalled();
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'loads a temporary file URL when resolving workspace assets',
    async () => {
      setContentMock.mockClear();
      gotoMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('<img src="references/logo.png">', join(tempDir, 'local-assets.png'), {
        chromePath: '/tmp/fake-chrome',
        assetBasePath: tempDir,
        assetRootPath: tempDir,
      });

      expect(setContentMock).not.toHaveBeenCalled();
      expect(gotoMock).toHaveBeenCalledWith(
        expect.stringContaining('export.html'),
        expect.objectContaining({ waitUntil: 'load' }),
      );
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'passes JPEG quality through to Chrome screenshot rendering',
    async () => {
      screenshotMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('<p>x</p>', join(tempDir, 'out.jpg'), {
        chromePath: '/tmp/fake-chrome',
        format: 'jpeg',
        quality: 97,
      });

      expect(screenshotMock).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'jpeg', quality: 97 }),
      );
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'uses high JPEG quality by default',
    async () => {
      screenshotMock.mockClear();
      const { exportImage } = await import('./image');
      await exportImage('<p>x</p>', join(tempDir, 'default-quality.jpg'), {
        chromePath: '/tmp/fake-chrome',
        format: 'jpeg',
      });

      expect(screenshotMock).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'jpeg', quality: 98 }),
      );
    },
    CHROME_TEST_TIMEOUT_MS,
  );

  it(
    'wraps puppeteer failures in EXPORTER_IMAGE_FAILED',
    async () => {
      screenshotMock.mockRejectedValueOnce(new Error('boom'));
      const { exportImage } = await import('./image');
      await expect(exportImage('<p>x</p>', join(tempDir, 'fail.png'))).rejects.toMatchObject({
        code: 'EXPORTER_IMAGE_FAILED',
      });
    },
    CHROME_TEST_TIMEOUT_MS,
  );
});
