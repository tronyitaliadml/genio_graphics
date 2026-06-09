// Loads the real cartelli fonts into the renderer (via the font-read IPC channel)
// so the block WYSIWYG canvas shows the true typeface (e.g. Anton). The generated
// PDF preview always uses the real fonts regardless; this only improves the canvas.

import { base64ToBytes } from './browser-io';

type FontState = 'loading' | 'ready' | 'failed';

const states = new Map<string, FontState>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function onFontsChanged(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function familyName(name: string): string {
  return `cartelli-${name.replace(/[^\w-]/g, '_')}`;
}

export function fontFamilyFor(name: string | undefined): string {
  const fallback = 'Helvetica, Arial, sans-serif';
  if (!name || name.trim().length === 0) return fallback;
  return states.get(name) === 'ready' ? `"${familyName(name)}", ${fallback}` : fallback;
}

export function ensureFont(name: string | undefined): void {
  if (!name || name.trim().length === 0 || states.has(name)) return;
  const api = window.codesign?.cartelli;
  if (!api) {
    states.set(name, 'failed');
    return;
  }
  states.set(name, 'loading');
  void api
    .readFont(name)
    .then(async (result) => {
      const bytes = base64ToBytes(result.bytesBase64);
      const face = new FontFace(familyName(name), bytes.buffer as ArrayBuffer);
      await face.load();
      (document.fonts as FontFaceSet).add(face);
      states.set(name, 'ready');
      notify();
    })
    .catch(() => {
      states.set(name, 'failed');
    });
}
