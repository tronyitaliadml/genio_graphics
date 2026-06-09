import { describe, expect, it } from 'vitest';
import { parseVisualEdits, upsertVisualEdit } from './visual-edits';

describe('visual edit persistence', () => {
  it('appends a visual edits block and parses it back', () => {
    const source = 'function App(){ return <main />; }';

    const next = upsertVisualEdit(source, 'body > main:nth-of-type(1)', {
      position: 'relative',
      left: '12px',
      top: '4px',
    });

    expect(next).toContain('VISUAL-EDITS-BEGIN');
    expect(parseVisualEdits(next)).toEqual({
      'body > main:nth-of-type(1)': {
        position: 'relative',
        left: '12px',
        top: '4px',
      },
    });
  });

  it('updates an existing selector without dropping other selectors', () => {
    const first = upsertVisualEdit('export default function App() { return null; }', '#hero', {
      left: '10px',
    });
    const second = upsertVisualEdit(first, '.title', { fontSize: '24px' });
    const third = upsertVisualEdit(second, '#hero', { top: '6px' });

    expect(parseVisualEdits(third)).toEqual({
      '#hero': { left: '10px', top: '6px' },
      '.title': { fontSize: '24px' },
    });
  });

  it('persists text content edits including empty text', () => {
    const first = upsertVisualEdit('function App(){ return <h1>Old</h1>; }', 'h1', {
      textContent: 'Nuovo testo',
    });
    const second = upsertVisualEdit(first, 'h1', { textContent: '' });

    expect(parseVisualEdits(first)).toEqual({ h1: { textContent: 'Nuovo testo' } });
    expect(parseVisualEdits(second)).toEqual({ h1: { textContent: '' } });
    expect(second).toContain('target.textContent = text');
    expect(second).toContain('requestAnimationFrame(retryTextEdits)');
  });

  it('wraps visual edits in a script tag for full HTML documents', () => {
    const source = '<!doctype html><html><body><main id="hero"></main></body></html>';

    const next = upsertVisualEdit(source, '#hero', { width: '400px' });

    expect(next).toContain('<script data-codesign-visual-edits-runtime>');
    expect(next).toContain('</script>\n</body>');
    expect(parseVisualEdits(next)).toEqual({ '#hero': { width: '400px' } });
  });
});
