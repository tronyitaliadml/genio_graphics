export interface VisualEditStyle {
  position?: string;
  left?: string;
  top?: string;
  width?: string;
  height?: string;
  fontSize?: string;
  fontFamily?: string;
  fontWeight?: string;
  color?: string;
  backgroundColor?: string;
  letterSpacing?: string;
  textShadow?: string;
  boxShadow?: string;
  textStroke?: string;
  zIndex?: string;
  textContent?: string;
}

export interface VisualEditsMap {
  [selector: string]: VisualEditStyle;
}

const VISUAL_EDITS_RE = /\/\*\s*VISUAL-EDITS-BEGIN\s*\*\/[\s\S]*?\/\*\s*VISUAL-EDITS-END\s*\*\//;

const STYLE_KEYS = [
  'position',
  'left',
  'top',
  'width',
  'height',
  'fontSize',
  'fontFamily',
  'fontWeight',
  'color',
  'backgroundColor',
  'letterSpacing',
  'textShadow',
  'boxShadow',
  'textStroke',
  'zIndex',
  'textContent',
] as const;

export function upsertVisualEdit(source: string, selector: string, style: VisualEditStyle): string {
  const current = parseVisualEdits(source);
  current[selector] = compactStyle({ ...(current[selector] ?? {}), ...style });
  const block = buildVisualEditsBlock(current);
  if (VISUAL_EDITS_RE.test(source)) return source.replace(VISUAL_EDITS_RE, block);
  if (looksLikeHtmlDocument(source)) return insertVisualEditsScript(source, block);
  return `${source.trimEnd()}\n\n${block}\n`;
}

export function parseVisualEdits(source: string): VisualEditsMap {
  const match = source.match(VISUAL_EDITS_RE);
  if (!match) return {};
  const jsonMatch = match[0].match(/const\s+__CODESIGN_VISUAL_EDITS__\s*=\s*({[\s\S]*?});/);
  if (!jsonMatch?.[1]) return {};
  try {
    const parsed = JSON.parse(jsonMatch[1]) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: VisualEditsMap = {};
    for (const [selector, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof selector !== 'string' || !value || typeof value !== 'object') continue;
      out[selector] = compactStyle(value as VisualEditStyle);
    }
    return out;
  } catch {
    return {};
  }
}

function buildVisualEditsBlock(edits: VisualEditsMap): string {
  return `/*VISUAL-EDITS-BEGIN*/
const __CODESIGN_VISUAL_EDITS__ = ${JSON.stringify(edits, null, 2)};
(function() {
  var edits = __CODESIGN_VISUAL_EDITS__;
  var cssName = {
    position: 'position',
    left: 'left',
    top: 'top',
    width: 'width',
    height: 'height',
    fontSize: 'font-size',
    fontFamily: 'font-family',
    fontWeight: 'font-weight',
    color: 'color',
    backgroundColor: 'background-color',
    letterSpacing: 'letter-spacing',
    textShadow: 'text-shadow',
    boxShadow: 'box-shadow',
    textStroke: '-webkit-text-stroke',
    zIndex: 'z-index'
  };
  var css = Object.keys(edits).map(function(selector) {
    var style = edits[selector] || {};
    var rules = Object.keys(style).map(function(key) {
      return cssName[key] && style[key] ? cssName[key] + ':' + style[key] + ' !important;' : '';
    }).filter(Boolean).join('');
    return rules ? selector + '{' + rules + '}' : '';
  }).filter(Boolean).join('\\n');
  if (css) {
    var el = document.querySelector('style[data-codesign-visual-edits]');
    if (!el) {
      el = document.createElement('style');
      el.setAttribute('data-codesign-visual-edits', 'true');
      document.head.appendChild(el);
    }
    el.textContent = css;
  }
  function applyTextEdits() {
    var pending = false;
    Object.keys(edits).forEach(function(selector) {
      var text = edits[selector] && edits[selector].textContent;
      if (typeof text !== 'string') return;
      var target = document.querySelector(selector);
      if (target) target.textContent = text;
      else pending = true;
    });
    return pending;
  }
  var attempts = 0;
  function retryTextEdits() {
    attempts += 1;
    var pending = applyTextEdits();
    if (pending && attempts < 60) {
      requestAnimationFrame(retryTextEdits);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', retryTextEdits, { once: true });
  } else {
    retryTextEdits();
  }
})();
/*VISUAL-EDITS-END*/`;
}

function looksLikeHtmlDocument(source: string): boolean {
  const head = source.trimStart().slice(0, 256).toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html');
}

function insertVisualEditsScript(source: string, block: string): string {
  const script = `<script data-codesign-visual-edits-runtime>\n${block}\n</script>`;
  const bodyClose = source.search(/<\/body\s*>/i);
  if (bodyClose >= 0) return `${source.slice(0, bodyClose)}${script}\n${source.slice(bodyClose)}`;
  const htmlClose = source.search(/<\/html\s*>/i);
  if (htmlClose >= 0) return `${source.slice(0, htmlClose)}${script}\n${source.slice(htmlClose)}`;
  return `${source.trimEnd()}\n${script}\n`;
}

function compactStyle(input: VisualEditStyle): VisualEditStyle {
  const out: VisualEditStyle = {};
  for (const key of STYLE_KEYS) {
    const value = input[key];
    if (key === 'textContent') {
      if (typeof value === 'string') out[key] = value;
      continue;
    }
    if (typeof value === 'string' && value.trim().length > 0) out[key] = value.trim();
  }
  return out;
}
