// PDF generation engine for cartelli — faithful port of core/pdf_generator.py
// (ReportLab) onto pdf-lib. Covers all zone types, embedded custom fonts,
// stroke/shadow text, bollini images, price/rate blocks, multi-product.
import fontkit from '@pdf-lib/fontkit';
import type { PDFFont, PDFImage, PDFName, PDFPage } from 'pdf-lib';
import {
  beginText,
  endText,
  LineJoinStyle,
  moveText,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  StandardFonts,
  setFillingColor,
  setFontAndSize,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  setTextRenderingMode,
  showText,
  TextRenderingMode,
} from 'pdf-lib';
import { applyDateCase, formatDateValue, pad2 } from './dates';
import {
  clamp01,
  cleanPriceText,
  discountPercentFloor,
  discountValue,
  fitImageInRect,
  formatPriceDecimal,
  normalizeNum,
  piecesNumber,
  splitPrice,
} from './numeric';
import type {
  Article,
  BlockElement,
  Bollino,
  PriceBlock,
  RateBlock,
  SharedContext,
  Template,
  Zone,
} from './types';

type RGBColor = ReturnType<typeof rgb>;
type BollinoRuntime = Bollino & { _keywords: string[] };

const MM = 72 / 25.4;
const MM_TO_PX = 3.7795;
const PX_TO_PT = 0.75;

const ZONE_LABEL: Record<string, string> = {
  logo: 'Logo marca',
  product_img: 'Foto prodotto',
  image_block: 'Blocco immagine',
  title: 'Titolo',
  description: 'Codici Metropolis',
  bullets: 'Bullet point',
  flash: 'Flash / Promo',
  date: 'Data',
  price_block: 'Blocco prezzo',
  rate_block: 'Blocco rata',
  codice: 'Codice prodotto',
  text_free: 'Testo libero',
  bollino: 'Bollino',
};
const STD: Record<string, StandardFonts> = {
  Helvetica: StandardFonts.Helvetica,
  Courier: StandardFonts.Courier,
  'Times-Roman': StandardFonts.TimesRoman,
};

function hexToColor(hex: string | null | undefined): RGBColor | null {
  if (!hex || String(hex).trim() === '' || String(hex).toLowerCase() === 'transparent') return null;
  const h = String(hex).replace('#', '');
  if (h.length < 6) return null;
  const r = Number.parseInt(h.slice(0, 2), 16) / 255;
  const g = Number.parseInt(h.slice(2, 4), 16) / 255;
  const b = Number.parseInt(h.slice(4, 6), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) return null;
  return rgb(r, g, b);
}

function isBlank(v: unknown): boolean {
  return v == null || ['', 'nan', 'none'].includes(String(v).trim().toLowerCase());
}

export async function generate(
  template: Template,
  article: Article,
  shared: SharedContext,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const pageW = template.page_width_mm * MM;
  const pageH = template.page_height_mm * MM;
  const page: PDFPage = doc.addPage([pageW, pageH]);

  const stdCache: Partial<Record<StandardFonts, PDFFont>> = {};
  const customCache = new Map<string, PDFFont | null>();
  const keyCache = new Map<PDFFont, PDFName>();

  async function stdFont(which: StandardFonts): Promise<PDFFont> {
    const cached = stdCache[which];
    if (cached) return cached;
    const font = await doc.embedFont(which);
    stdCache[which] = font;
    return font;
  }
  async function customFont(name: string): Promise<PDFFont | null> {
    if (customCache.has(name)) return customCache.get(name) ?? null;
    const bytes = shared.loadFont ? await shared.loadFont(name) : null;
    if (bytes) {
      const font = await doc.embedFont(bytes, { subset: false });
      customCache.set(name, font);
      return font;
    }
    customCache.set(name, null);
    return null;
  }
  function fontKey(font: PDFFont): PDFName {
    let key = keyCache.get(font);
    if (!key) {
      key = page.node.newFontDictionary(font.name, font.ref);
      keyCache.set(font, key);
    }
    return key;
  }
  async function standardByName(name: string | undefined): Promise<PDFFont> {
    if (name && STD[name]) return stdFont(STD[name]);
    return stdFont(StandardFonts.Helvetica);
  }
  // custom font → used as-is (ignores bold/italic); else bold/italic → Helvetica
  // variants; else standard font by name.
  async function resolveFont(
    name: string | undefined,
    bold: boolean | undefined,
    italic: boolean | undefined,
    boldOnly = false,
  ): Promise<PDFFont> {
    const c = await customFont(name || 'Helvetica');
    if (c) return c;
    if (boldOnly) {
      if (bold) return stdFont(StandardFonts.HelveticaBold);
      return standardByName(name);
    }
    if (bold && italic) return stdFont(StandardFonts.HelveticaBoldOblique);
    if (bold) return stdFont(StandardFonts.HelveticaBold);
    if (italic) return stdFont(StandardFonts.HelveticaOblique);
    return standardByName(name);
  }

  const bollini: BollinoRuntime[] = (shared.bollini || []).map((b) => ({
    ...b,
    _keywords: (JSON.parse(b.keywords_json || '[]') as string[])
      .map((k) => k.toLowerCase())
      .filter((k) => k.trim()),
  }));
  function itemMatchesKeyword(item: string, kw: string): boolean {
    if (item === kw) return true;
    if (item.startsWith(kw)) {
      const r = item.slice(kw.length);
      return !!r && !/[a-z0-9]/i.test(r.charAt(0));
    }
    return false;
  }
  function findBollinoForText(text: string): BollinoRuntime | null {
    const t = text.trim().toLowerCase();
    for (const b of bollini) for (const kw of b._keywords) if (kw === t) return b;
    for (const b of bollini) for (const kw of b._keywords) if (itemMatchesKeyword(t, kw)) return b;
    return null;
  }

  function field(zone: Zone, key: string, def: string | '' = ''): unknown {
    const idx = Math.trunc(Number(zone.product_index || 1) || 1);
    const cands = idx <= 1 ? [key, `${key}_1`] : [`${key}_${idx}`];
    for (const c of cands) {
      const v = article[c];
      if (!isBlank(v)) return v;
    }
    if ((key === 'categoria' || key === 'image_url') && shared.getMaster) {
      const codice = String(field(zone, 'codice_prodotto', '')).trim();
      if (codice) {
        const m = shared.getMaster(codice);
        if (m?.[key]) return m[key];
      }
    }
    return def;
  }
  const priceBlock = (kw: string): PriceBlock | null | undefined =>
    shared.getPriceBlock ? shared.getPriceBlock(kw) : shared.price_blocks?.[kw];
  const rateBlock = (kw: string): RateBlock | null | undefined =>
    shared.getRateBlock ? shared.getRateBlock(kw) : shared.rate_blocks?.[kw];

  function zoneRect(z: Zone): [number, number, number, number] {
    const x = z.x_mm * MM_TO_PX * PX_TO_PT;
    const yC = z.y_mm * MM_TO_PX * PX_TO_PT;
    const w = z.w_mm * MM_TO_PX * PX_TO_PT;
    const h = z.h_mm * MM_TO_PX * PX_TO_PT;
    return [x, pageH - yC - h, w, h];
  }

  // stroke+fill text in two passes (faithful to Python: stroke width 2W when also filled)
  function styledText(
    text: string,
    x: number,
    y: number,
    size: number,
    font: PDFFont,
    fillColor: RGBColor | null,
    strokeColor: RGBColor | null,
    strokeWidth: number,
  ): void {
    const enc = font.encodeText(text);
    const key = fontKey(font);
    const hasFill = !!fillColor;
    const hasStroke = strokeWidth > 0 && !!strokeColor;
    const ops = [];
    if (hasStroke && strokeColor) {
      ops.push(
        pushGraphicsState(),
        beginText(),
        setFontAndSize(key, size),
        setTextRenderingMode(TextRenderingMode.Outline),
        setLineWidth(hasFill ? strokeWidth * 2 : strokeWidth),
        setLineJoin(LineJoinStyle.Round),
        setStrokingColor(strokeColor),
        moveText(x, y),
        showText(enc),
        endText(),
        popGraphicsState(),
      );
    }
    if (hasFill && fillColor) {
      ops.push(
        pushGraphicsState(),
        beginText(),
        setFontAndSize(key, size),
        setTextRenderingMode(TextRenderingMode.Fill),
        setFillingColor(fillColor),
        moveText(x, y),
        showText(enc),
        endText(),
        popGraphicsState(),
      );
    }
    if (ops.length) page.pushOperators(...ops);
  }

  // word-wrap faithful to ReportLab wordWrap="CJK": per word on Latin, reserving the
  // width of a trailing space (so "Lavatrice LG 8kg " > iw wraps "8kg").
  function wrap(text: string, font: PDFFont, size: number, maxW: number): string[] {
    const sp = font.widthOfTextAtSize(' ', size);
    const lines: string[] = [];
    for (const para of String(text).split('\n')) {
      const words = para.split(/\s+/).filter((w) => w !== '');
      let cur = '';
      for (const word of words) {
        const cand = cur === '' ? word : `${cur} ${word}`;
        if (font.widthOfTextAtSize(cand, size) + sp <= maxW) cur = cand;
        else if (cur === '') {
          let ch = '';
          for (const c of word) {
            if (font.widthOfTextAtSize(ch + c, size) + sp > maxW && ch) {
              lines.push(ch);
              ch = c;
            } else ch += c;
          }
          cur = ch;
        } else {
          lines.push(cur);
          cur = word;
        }
      }
      if (cur !== '') lines.push(cur);
    }
    return lines.length ? lines : [''];
  }

  async function drawTextZone(
    z: Zone,
    ix: number,
    iy: number,
    iw: number,
    ih: number,
    text: unknown,
  ): Promise<void> {
    if (!text) return;
    const size = Math.min(z.font_size, ih * 0.8);
    const font = await resolveFont(z.font_name, z.font_bold, z.font_italic);
    const leading = z.font_size * (z.line_spacing ?? 1.2);
    const color = hexToColor(z.text_color) || rgb(0, 0, 0);
    const lines = wrap(String(text), font, size, iw);
    const top = iy + (ih - lines.length * leading) / 2 + lines.length * leading;
    const drawLines = (col: RGBColor, dx: number, dy: number) =>
      lines.forEach((ln, i) => {
        const w = font.widthOfTextAtSize(ln, size);
        let x = ix;
        if (z.text_align === 'center') x = ix + (iw - w) / 2;
        else if (z.text_align === 'right') x = ix + iw - w;
        page.drawText(ln, { x: x + dx, y: top - size - leading * i - dy, size, font, color: col });
      });
    if (z.text_shadow_enabled) {
      const sc = hexToColor(z.text_shadow_color) || rgb(0, 0, 0);
      drawLines(sc, (z.text_shadow_dx ?? 1) * MM, (z.text_shadow_dy ?? 1) * MM);
    }
    drawLines(color, 0, 0);
  }

  async function drawBullets(
    z: Zone,
    ix: number,
    iy: number,
    iw: number,
    ih: number,
  ): Promise<void> {
    const raw = field(z, 'bullet_point', '');
    if (!raw) return;
    const allLines = String(raw)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const font = await resolveFont(z.font_name, z.font_bold, false, true);
    const color = hexToColor(z.text_color) || rgb(0, 0, 0);
    const size = z.font_size;
    const lineH = size * (z.bullet_spacing ?? 1.4) * (72 / 96);
    const prefix = `${z.bullet_char || '•'}  `;
    const prefixW = font.widthOfTextAtSize(prefix, size);
    const textIw = iw - prefixW;
    let curY = iy + ih - size;
    for (const line of allLines) {
      if (curY < iy) break;
      const b = findBollinoForText(line);
      if (b && b.mode === 'replace') continue;
      page.drawText(prefix, { x: ix, y: curY, size, font, color });
      let textLine = '';
      for (const word of line.split(/\s+/)) {
        const test = `${textLine} ${word}`.trim();
        if (font.widthOfTextAtSize(test, size) <= textIw) textLine = test;
        else {
          page.drawText(textLine, { x: ix + prefixW, y: curY, size, font, color });
          curY -= lineH;
          if (curY < iy) break;
          textLine = word;
        }
      }
      if (textLine && curY >= iy)
        page.drawText(textLine, { x: ix + prefixW, y: curY, size, font, color });
      curY -= lineH;
    }
  }

  function parseFlashItems(z: Zone): string[] {
    const raw = field(z, 'flash', '');
    if (!raw) return [];
    const items: string[] = [];
    for (const l of String(raw).split('\n'))
      for (const p of l.split(',')) {
        const t = p.trim();
        if (t) items.push(t);
      }
    return items;
  }
  async function drawFlashZone(
    z: Zone,
    ix: number,
    iy: number,
    iw: number,
    ih: number,
  ): Promise<void> {
    const items = parseFlashItems(z);
    if (!items.length) return;
    const vis = items.filter((it) => {
      const b = findBollinoForText(it);
      return !(b && b.mode === 'replace');
    });
    await drawTextZone(z, ix, iy, iw, ih, vis.join(', '));
  }

  async function embedImageFile(path: string): Promise<PDFImage | null> {
    if (!path) return null;
    const bytes = shared.io ? await shared.io.readFile(path) : null;
    if (!bytes) return null;
    try {
      return /\.png(\?|$)/i.test(path) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    } catch {
      return null;
    }
  }
  function resolveImagePath(z: Zone): string {
    const t = z.zone_type || z.type;
    if (z.image_path) return z.image_path;
    if (t === 'logo' && shared.findLogo)
      return shared.findLogo(String(field(z, 'categoria', ''))) || '';
    if (t === 'product_img') {
      if (shared.findProductImage) {
        const p = shared.findProductImage(String(field(z, 'codice_prodotto', '')));
        if (p) return p;
      }
      const u = field(z, 'image_url', '');
      if (u) return String(u);
    }
    return '';
  }
  async function drawImageZone(z: Zone, x: number, y: number, w: number, h: number): Promise<void> {
    const img = await embedImageFile(resolveImagePath(z));
    const t = z.zone_type || z.type || '';
    if (!img) {
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        borderColor: rgb(0x37 / 255, 0x41 / 255, 0x51 / 255),
        borderWidth: 0.5,
      });
      const label = ZONE_LABEL[t] || t;
      const f = await stdFont(StandardFonts.Helvetica);
      const tw = f.widthOfTextAtSize(label, 8);
      page.drawText(label, {
        x: x + w / 2 - tw / 2,
        y: y + h / 2 - 4,
        size: 8,
        font: f,
        color: rgb(0x6b / 255, 0x72 / 255, 0x80 / 255),
      });
      return;
    }
    if (t === 'logo' && (z.logo_fixed_height_mm ?? 0) > 0) {
      let fh = (z.logo_fixed_height_mm ?? 0) * MM;
      let fw = fh * (img.width / img.height);
      if (fw > w) {
        fw = w;
        fh = fw * (img.height / img.width);
      }
      const dy = y + (h - fh) / 2;
      let dx = x + (w - fw) / 2;
      if (z.logo_align === 'left') dx = x;
      else if (z.logo_align === 'right') dx = x + w - fw;
      page.drawImage(img, { x: dx, y: dy, width: fw, height: fh });
      return;
    }
    const [ox, oy, ow, oh] = fitImageInRect(img.width, img.height, w, h, z.image_fit || 'contain');
    page.drawImage(img, { x: x + ox, y: y + oy, width: ow, height: oh });
  }

  async function drawBollinoImage(
    b: Bollino,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Promise<void> {
    const img = await embedImageFile(b.image_path || '');
    if (!img) return;
    const [ox, oy, ow, oh] = fitImageInRect(img.width, img.height, w, h, 'contain');
    page.drawImage(img, { x: x + ox, y: y + oy, width: ow, height: oh });
  }
  async function drawBollinoZone(
    z: Zone,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Promise<void> {
    const items: string[] = [];
    const flash = field(z, 'flash', '');
    if (flash) {
      const lines = String(flash)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 1) {
        const parts = (lines[0] ?? '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        items.push(...(parts.length > 1 ? parts : lines));
      } else items.push(...lines);
    }
    const bullets = field(z, 'bullet_point', '');
    if (bullets)
      items.push(
        ...String(bullets)
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
      );
    const bid = Math.trunc(Number(z.bollino_id || 0) || 0);
    if (bid) {
      const t = bollini.find((b) => b.id === bid);
      if (
        t &&
        items.some((it) =>
          t._keywords.some((kw) => itemMatchesKeyword(it.trim().toLowerCase(), kw)),
        )
      )
        await drawBollinoImage(t, x, y, w, h);
    } else {
      for (const it of items) {
        const b = findBollinoForText(it);
        if (b) {
          await drawBollinoImage(b, x, y, w, h);
          break;
        }
      }
    }
  }

  function renderArea(
    w: number,
    h: number,
    x: number,
    y: number,
    bgW: number,
    bgH: number,
  ): [number, number, number, number] {
    const pr = bgW / bgH;
    const zr = w / h;
    if (zr > pr) {
      const rh = h;
      const rw = h * pr;
      return [x + (w - rw) / 2, y, rw, rh];
    }
    const rw = w;
    const rh = w / pr;
    return [x, y + (h - rh) / 2, rw, rh];
  }
  async function drawBlockElements(
    elements: BlockElement[],
    data: Record<string, string>,
    x: number,
    y: number,
    w: number,
    h: number,
    bgW: number,
    bgH: number,
    ovr: Record<number, Partial<BlockElement>> = {},
  ): Promise<void> {
    const [rx, ry, rw, rh] = renderArea(w, h, x, y, bgW, bgH);
    const sx = rw / (bgW * MM);
    const sy = rh / (bgH * MM);
    const indexed = elements
      .map((el, idx) => ({ el, idx }))
      .sort((a, b) => (a.el.z_index || 0) - (b.el.z_index || 0));
    for (const { el: el0, idx } of indexed) {
      const el = ovr[idx] ? { ...el0, ...ovr[idx] } : el0;
      const fieldName = el.field;
      const text = String((fieldName ? data[fieldName] : undefined) ?? el.static_text ?? '');
      if (!text) continue;
      const elX = rx + (el.x_mm || 0) * MM * sx;
      const elW = (el.w_mm ?? 40) * MM * sx;
      const elH = (el.h_mm ?? 10) * MM * sy;
      const elY = ry + rh - (el.y_mm || 0) * MM * sy - elH;
      const size = (el.font_size ?? 14) * sy;
      const fill = hexToColor(el.color || '#000000');
      const font = await resolveFont(el.font_name, el.bold, el.italic);
      const align = el.align || 'left';
      const strW = font.widthOfTextAtSize(text, size);
      let xPos = elX;
      if (align === 'center') xPos = elX + elW / 2 - strW / 2;
      else if (align === 'right') xPos = elX + elW - strW;
      const yPos = elY + (elH - size) / 2;
      const strokeW = (el.stroke_width || 0) * sy;
      const strokeCol = hexToColor(el.stroke_color || '#000000');
      if (el.shadow_enabled) {
        const sc = hexToColor(el.shadow_color || '#000000') || rgb(0, 0, 0);
        const sdx = (el.shadow_dx ?? 1) * MM * sx;
        const sdy = (el.shadow_dy ?? 1) * MM * sy;
        const sop = Math.max(0, Math.min(1, el.shadow_opacity ?? 0.35));
        page.drawText(text, { x: xPos + sdx, y: yPos - sdy, size, font, color: sc, opacity: sop });
      }
      styledText(text, xPos, yPos, size, font, fill, strokeCol, strokeW);
    }
  }
  function priceData(z: Zone): Record<string, string> {
    const pi = field(z, 'prezzo_iniziale', '');
    const ps = field(z, 'prezzo_scontato', '');
    const [pii, pid] = splitPrice(pi);
    const [psi, psd] = splitPrice(ps);
    const sv = formatPriceDecimal(discountValue(pi, ps));
    const [svi, svd] = splitPrice(sv);
    return {
      prezzo_iniziale: cleanPriceText(pi),
      prezzo_iniziale_int: pii,
      prezzo_iniziale_dec: pid,
      prezzo_scontato: cleanPriceText(ps),
      prezzo_scontato_int: psi,
      prezzo_scontato_dec: psd,
      sconto_valore: sv,
      sconto_valore_int: svi,
      sconto_valore_dec: svd,
      sconto_percentuale: discountPercentFloor(pi, ps),
      pezzi: piecesNumber(field(z, 'pezzi', '')),
      blocco_prezzo: String(field(z, 'blocco_prezzo', '')),
    };
  }
  async function drawPriceBlock(
    z: Zone,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Promise<void> {
    const kw = String(field(z, 'blocco_prezzo', '')).trim();
    if (!kw) return;
    const blk = priceBlock(kw);
    if (!blk) {
      shared.logger?.warn(`price block '${kw}' assente`);
      return;
    }
    const bgImg = await embedImageFile(blk.background_png_path || '');
    const bgW = Number(blk.bg_w_mm ?? 100);
    const bgH = Number(blk.bg_h_mm ?? 50);
    if (bgImg) {
      const [rx, ry, rw, rh] = renderArea(w, h, x, y, bgW, bgH);
      page.drawImage(bgImg, { x: rx, y: ry, width: rw, height: rh });
    }
    await drawBlockElements(
      JSON.parse(blk.elements_json || '[]') as BlockElement[],
      priceData(z),
      x,
      y,
      w,
      h,
      bgW,
      bgH,
      z.internal_overrides || {},
    );
  }
  async function drawRateBlock(z: Zone, x: number, y: number, w: number, h: number): Promise<void> {
    if (
      String(field(z, 'rata', ''))
        .trim()
        .toLowerCase() !== 'x'
    )
      return;
    const kw = z.rate_keyword || z.content_data?.rate_keyword || '';
    if (!kw) return;
    const blk = rateBlock(kw);
    if (!blk) {
      shared.logger?.warn(`rate block '${kw}' assente`);
      return;
    }
    const prezzo = normalizeNum(field(z, 'prezzo_scontato', ''));
    if (Number.isNaN(prezzo)) return;
    const ps = cleanPriceText(field(z, 'prezzo_scontato', ''));
    const n = Math.trunc(Number(z.rate_count || 12) || 12);
    if (n < 1) return;
    const cents = Math.floor((prezzo / n) * 100);
    const ri = Math.trunc(cents / 100);
    const rd = cents % 100;
    const bgImg = await embedImageFile(blk.background_png_path || '');
    const bgW = Number(blk.bg_w_mm ?? 100);
    const bgH = Number(blk.bg_h_mm ?? 50);
    if (bgImg) {
      const [rx, ry, rw, rh] = renderArea(w, h, x, y, bgW, bgH);
      page.drawImage(bgImg, { x: rx, y: ry, width: rw, height: rh });
    }
    const data: Record<string, string> = {
      rata_int: String(ri),
      rata_dec: pad2(rd),
      rata_full: `${ri},${pad2(rd)}`,
      num_rate: String(n),
      prezzo_scontato: ps,
      prezzo_scontato_int: String(Math.trunc(prezzo)),
      prezzo_scontato_dec: pad2(Math.round(Math.abs(prezzo - Math.trunc(prezzo)) * 100)),
    };
    await drawBlockElements(
      JSON.parse(blk.elements_json || '[]') as BlockElement[],
      data,
      x,
      y,
      w,
      h,
      bgW,
      bgH,
      z.internal_overrides || {},
    );
  }

  const bg = hexToColor(template.background_color);
  if (bg) page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: bg });

  for (const z of template.zones) {
    if (z.visible === false) continue;
    const t = z.zone_type || z.type;
    const [x, y, w, h] = zoneRect(z);
    const ix = x + z.pad_left * MM;
    const iy = y + z.pad_bottom * MM;
    const iw = w - z.pad_left * MM - z.pad_right * MM;
    const ih = h - z.pad_top * MM - z.pad_bottom * MM;
    if (z.bg_color) {
      const c = hexToColor(z.bg_color);
      if (c)
        page.drawRectangle({ x, y, width: w, height: h, color: c, opacity: clamp01(z.bg_opacity) });
    }
    if ((z.border_width ?? 0) > 0 && z.border_color) {
      const c = hexToColor(z.border_color);
      if (c)
        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          borderColor: c,
          borderWidth: z.border_width ?? 0,
        });
    }

    if (t === 'logo' || t === 'product_img' || t === 'image_block')
      await drawImageZone(z, x, y, w, h);
    else if (t === 'title') await drawTextZone(z, ix, iy, iw, ih, field(z, 'titolo', ''));
    else if (t === 'description')
      await drawTextZone(z, ix, iy, iw, ih, field(z, 'codici_metropolis', ''));
    else if (t === 'codice') await drawTextZone(z, ix, iy, iw, ih, field(z, 'codice_prodotto', ''));
    else if (t === 'text_free')
      await drawTextZone(z, ix, iy, iw, ih, z.content_data?.text || z.static_text);
    else if (t === 'date')
      await drawTextZone(
        z,
        ix,
        iy,
        iw,
        ih,
        applyDateCase(formatDateValue(field(z, 'data', ''), z.date_format), z.date_text_case),
      );
    else if (t === 'bullets') await drawBullets(z, ix, iy, iw, ih);
    else if (t === 'flash') await drawFlashZone(z, ix, iy, iw, ih);
    else if (t === 'bollino') await drawBollinoZone(z, x, y, w, h);
    else if (t === 'price_block') await drawPriceBlock(z, x, y, w, h);
    else if (t === 'rate_block') await drawRateBlock(z, x, y, w, h);
  }
  return doc.save();
}
