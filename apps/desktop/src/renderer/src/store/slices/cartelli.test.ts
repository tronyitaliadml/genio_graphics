import type { BootstrapResult } from '@open-codesign/cartelli-engine';
import { describe, expect, it } from 'vitest';
import { cartelliErrorMessage, projectCartelliBootstrap } from './cartelli';

const bootstrap: BootstrapResult = {
  schemaVersion: 1,
  templates: [
    {
      id: 2,
      name: 'Volantino',
      page_width_mm: 210,
      page_height_mm: 297,
      zones: [],
    },
    {
      id: 1,
      name: 'A4 base',
      page_width_mm: 210,
      page_height_mm: 297,
      zones: [],
    },
  ],
  priceBlocks: {},
  rateBlocks: {},
  bollini: [],
  settings: {
    cartelli_store_root: '\\\\server\\share\\cartelli-store',
  },
  previewArticles: [{ codice_prodotto: 'ABC' }],
  fontsAvailable: ['Inter'],
  aiPromptDefaults: { systemPrompt: 'sys', categoryGuidelines: 'cat' },
};

describe('projectCartelliBootstrap', () => {
  it('sorts templates and exposes the shared store root from settings', () => {
    const state = projectCartelliBootstrap(bootstrap, 123);

    expect(state.status).toBe('ready');
    expect(state.templates.map((template) => template.name)).toEqual(['A4 base', 'Volantino']);
    expect(state.storeRoot).toBe('\\\\server\\share\\cartelli-store');
    expect(state.loadedAt).toBe(123);
  });
});

describe('cartelliErrorMessage', () => {
  it('maps conflict failures to the multi-user reload message', () => {
    expect(cartelliErrorMessage(new Error('ConflictError: record modified'))).toBe(
      'modificato da altro utente, ricarico',
    );
  });
});
