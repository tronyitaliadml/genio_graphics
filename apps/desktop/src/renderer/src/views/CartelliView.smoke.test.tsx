// @vitest-environment happy-dom

import type { BootstrapResult, TemplateRecord } from '@open-codesign/cartelli-engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./cartelli/TemplateCanvas', () => ({
  TemplateCanvas: () => <div data-testid="template-canvas">A4 canvas</div>,
}));

vi.mock('./cartelli/BlockCanvas', () => ({
  BlockCanvas: () => <div data-testid="block-canvas">Block canvas</div>,
}));

vi.mock('./cartelli/FreeEditor', () => ({
  FreeEditor: () => <div data-testid="free-editor">Free editor</div>,
}));

vi.mock('./cartelli/PdfPreview', () => ({
  PdfPreview: ({ bytes, width }: { bytes: Uint8Array | null; width: number }) => (
    <canvas
      data-testid="cartelli-preview-canvas"
      data-bytes={String(bytes?.byteLength ?? 0)}
      width={width}
      height={24}
    />
  ),
}));

const template: TemplateRecord = {
  id: 1,
  name: 'A4 smoke',
  page_width_mm: 210,
  page_height_mm: 297,
  background_color: '#ffffff',
  zones: [
    {
      zone_type: 'title',
      x_mm: 10,
      y_mm: 10,
      w_mm: 90,
      h_mm: 18,
      pad_left: 0,
      pad_right: 0,
      pad_top: 0,
      pad_bottom: 0,
      font_size: 14,
      text_color: '#000000',
    },
  ],
};

const bootstrap: BootstrapResult = {
  schemaVersion: 1,
  templates: [template],
  priceBlocks: {},
  rateBlocks: {},
  bollini: [],
  settings: {
    cartelli_store_root: 'C:\\tmp\\cartelli-smoke',
  },
  previewArticles: [{ codice_prodotto: 'SMOKE-1', titolo: 'Smoke product' }],
  fontsAvailable: [],
  aiPromptDefaults: { systemPrompt: 'sys', categoryGuidelines: 'cat' },
};

function pdfBase64(): string {
  return btoa('%PDF-1.7 smoke');
}

function textContent(): string {
  return document.body.textContent ?? '';
}

function clickButton(label: string): void {
  const button = Array.from(document.querySelectorAll('button')).find((item) =>
    (item.textContent ?? '').includes(label),
  );
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Button not found: ${label}`);
  button.click();
}

async function waitFor(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for smoke condition');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

describe('CartelliView smoke', () => {
  let root: Root | null = null;
  const generate = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    generate.mockResolvedValue({ schemaVersion: 1, pdfBase64: pdfBase64() });
    Object.defineProperty(window, 'codesign', {
      configurable: true,
      value: {
        cartelli: {
          bootstrap: vi.fn().mockResolvedValue(bootstrap),
          generate,
          saveTemplate: vi.fn().mockResolvedValue({ schemaVersion: 1, id: 1 }),
          deleteTemplate: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          saveBollino: vi.fn().mockResolvedValue({ schemaVersion: 1, id: 1 }),
          deleteBollino: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          savePriceBlock: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          deletePriceBlock: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          saveRateBlock: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          deleteRateBlock: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          setSettingsBatch: vi.fn().mockResolvedValue({ schemaVersion: 1, ok: true }),
          getStoreRoot: vi.fn().mockResolvedValue({
            schemaVersion: 1,
            root: 'C:\\tmp\\cartelli-smoke',
            isDefault: true,
          }),
          setStoreRoot: vi.fn().mockResolvedValue({
            schemaVersion: 1,
            root: 'C:\\tmp\\cartelli-smoke',
            isDefault: false,
          }),
          importRows: vi.fn(),
          generateBatch: vi.fn(),
          exportZip: vi.fn(),
          exportMerged: vi.fn(),
          uploadImage: vi.fn(),
          savePdfs: vi.fn(),
          saveArticleMemory: vi.fn(),
          readAsset: vi.fn(),
          readFont: vi.fn(),
          importMaster: vi.fn(),
          describe: vi.fn(),
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    act(() => {
      root?.unmount();
    });
    root = null;
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('loads bootstrap, navigates all tabs, and renders a non-empty editor PDF preview canvas', async () => {
    const { CartelliView } = await import('./CartelliView');
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(<CartelliView />);
    });

    await waitFor(() => textContent().includes('A4 smoke'));
    expect(window.codesign?.cartelli.bootstrap).toHaveBeenCalledTimes(1);
    expect(textContent()).toContain('Cartelli');

    for (const label of ['Genera', 'Bollini', 'Blocchi prezzo/rata', 'Impostazioni']) {
      await act(async () => {
        clickButton(label);
      });
      expect(textContent()).toContain(label);
    }

    await act(async () => {
      clickButton('Editor template');
    });
    await act(async () => {
      clickButton('Anteprima');
      vi.advanceTimersByTime(600);
    });

    await waitFor(() => generate.mock.calls.length > 0);
    const canvas = document.querySelector('[data-testid="cartelli-preview-canvas"]');
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(Number((canvas as HTMLCanvasElement).dataset['bytes'])).toBeGreaterThan(0);
    expect((canvas as HTMLCanvasElement).width).toBeGreaterThan(0);
  });
});
