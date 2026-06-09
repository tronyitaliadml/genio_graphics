import type {
  Article,
  BollinoRecord,
  BootstrapResult,
  PriceBlockRecord,
  RateBlockRecord,
  TemplateRecord,
} from '@open-codesign/cartelli-engine';
import type { CodesignState } from '../../store.js';

type SetState = (
  updater: ((state: CodesignState) => Partial<CodesignState> | object) | Partial<CodesignState>,
) => void;
type GetState = () => CodesignState;

export type CartelliLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface CartelliState {
  status: CartelliLoadStatus;
  templates: TemplateRecord[];
  priceBlocks: Record<string, PriceBlockRecord>;
  rateBlocks: Record<string, RateBlockRecord>;
  bollini: BollinoRecord[];
  settings: Record<string, string>;
  previewArticles: Article[];
  fontsAvailable: string[];
  aiPromptDefaults: { systemPrompt: string; categoryGuidelines: string };
  storeRoot: string | null;
  error: string | null;
  loadedAt: number | null;
}

export interface CartelliSlice {
  cartelli: CartelliState;
  loadCartelliBootstrap: () => Promise<void>;
  clearCartelliError: () => void;
}

export const CARTELLI_CONFLICT_MESSAGE = 'modificato da altro utente, ricarico';

export function createInitialCartelliState(): CartelliState {
  return {
    status: 'idle',
    templates: [],
    priceBlocks: {},
    rateBlocks: {},
    bollini: [],
    settings: {},
    previewArticles: [],
    fontsAvailable: [],
    aiPromptDefaults: { systemPrompt: '', categoryGuidelines: '' },
    storeRoot: null,
    error: null,
    loadedAt: null,
  };
}

export function cartelliErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();
  if (normalized.includes('conflict') || normalized.includes('modified')) {
    return CARTELLI_CONFLICT_MESSAGE;
  }
  return message.length > 0 ? message : 'Errore Cartelli';
}

export function projectCartelliBootstrap(result: BootstrapResult, loadedAt: number): CartelliState {
  return {
    status: 'ready',
    templates: [...result.templates].sort((left, right) =>
      left.name.localeCompare(right.name, 'it', { sensitivity: 'base' }),
    ),
    priceBlocks: result.priceBlocks,
    rateBlocks: result.rateBlocks,
    bollini: result.bollini,
    settings: result.settings,
    previewArticles: result.previewArticles,
    fontsAvailable: result.fontsAvailable,
    aiPromptDefaults: result.aiPromptDefaults,
    storeRoot: result.settings['cartelli_store_root'] ?? null,
    error: null,
    loadedAt,
  };
}

export function makeCartelliSlice(set: SetState, get: GetState): CartelliSlice {
  return {
    cartelli: createInitialCartelliState(),

    async loadCartelliBootstrap() {
      const api = window.codesign?.cartelli;
      if (!api) {
        set({
          cartelli: {
            ...get().cartelli,
            status: 'error',
            error: 'API Cartelli non disponibile',
          },
        });
        return;
      }

      set({ cartelli: { ...get().cartelli, status: 'loading', error: null } });
      try {
        const result = await api.bootstrap();
        set({ cartelli: projectCartelliBootstrap(result, Date.now()) });
      } catch (error) {
        set({
          cartelli: {
            ...get().cartelli,
            status: 'error',
            error: cartelliErrorMessage(error),
          },
        });
      }
    },

    clearCartelliError() {
      set({ cartelli: { ...get().cartelli, error: null } });
    },
  };
}
