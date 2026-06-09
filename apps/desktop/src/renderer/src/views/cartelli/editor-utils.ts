import type { Article, TemplateRecord, Zone } from '@open-codesign/cartelli-engine';

export const DEFAULT_PAGE_WIDTH_MM = 210;
export const DEFAULT_PAGE_HEIGHT_MM = 297;

export type TextAlign = NonNullable<Zone['text_align']>;
export type ImageFitValue = NonNullable<Zone['image_fit']>;

export interface EditorZone extends Zone {
  id: string;
  zone_type: string;
}

export interface EditorTemplate {
  id: number | null;
  name: string;
  description: string;
  page_width_mm: number;
  page_height_mm: number;
  background_color: string;
  zones: EditorZone[];
}

export interface EditorGuide {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  style: string;
}

export interface ZoneMeta {
  label: string;
  token: 'accent' | 'success' | 'warning' | 'error' | 'muted';
}

export const ZONE_TYPES = {
  logo: { label: 'Logo marca', token: 'accent' },
  product_img: { label: 'Foto prodotto', token: 'success' },
  title: { label: 'Titolo', token: 'warning' },
  description: { label: 'Codici Metropolis', token: 'muted' },
  bullets: { label: 'Bullet point', token: 'accent' },
  flash: { label: 'Flash / Promo', token: 'error' },
  date: { label: 'Data', token: 'success' },
  price_block: { label: 'Blocco prezzo', token: 'warning' },
  rate_block: { label: 'Blocco rata', token: 'error' },
  codice: { label: 'Codice prodotto', token: 'muted' },
  image_block: { label: 'Blocco immagine', token: 'success' },
  text_free: { label: 'Testo libero', token: 'accent' },
  bollino: { label: 'Bollino', token: 'warning' },
} as const satisfies Record<string, ZoneMeta>;

export const TEXT_ZONE_TYPES = new Set([
  'title',
  'description',
  'bullets',
  'flash',
  'date',
  'codice',
  'text_free',
]);
export const IMAGE_ZONE_TYPES = new Set(['logo', 'product_img', 'image_block']);
export const FALLBACK_ZONE_META = { label: 'Zona', token: 'muted' } as const satisfies ZoneMeta;

export function zoneMetaFor(type: string): ZoneMeta {
  return Object.prototype.hasOwnProperty.call(ZONE_TYPES, type)
    ? ZONE_TYPES[type as keyof typeof ZONE_TYPES]
    : { label: type || FALLBACK_ZONE_META.label, token: FALLBACK_ZONE_META.token };
}

let zoneSequence = 0;

export function nextZoneId(): string {
  zoneSequence += 1;
  return `zone-${Date.now().toString(36)}-${zoneSequence}`;
}

export function blankTemplate(): EditorTemplate {
  return {
    id: null,
    name: '',
    description: '',
    page_width_mm: DEFAULT_PAGE_WIDTH_MM,
    page_height_mm: DEFAULT_PAGE_HEIGHT_MM,
    background_color: '#FFFFFF',
    zones: [],
  };
}

export function makeZone(type: string, index = 0): EditorZone {
  return {
    id: nextZoneId(),
    zone_type: type,
    type,
    x_mm: 18 + index * 4,
    y_mm: 18 + index * 4,
    w_mm: 58,
    h_mm: 24,
    font_name: 'Helvetica',
    font_size: 14,
    font_bold: false,
    font_italic: false,
    text_color: '#000000',
    text_align: 'left',
    line_spacing: 1.2,
    bg_color: '',
    bg_opacity: 1,
    border_color: '',
    border_width: 0,
    pad_top: 2,
    pad_bottom: 2,
    pad_left: 2,
    pad_right: 2,
    image_fit: 'contain',
    visible: true,
    static_text: '',
    product_index: 1,
  };
}

function zoneIdFrom(raw: Zone, index: number): string {
  const candidate = (raw as { id?: unknown }).id;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : `zone-${index + 1}`;
}

export function cloneTemplateForEditor(template: TemplateRecord): EditorTemplate {
  return {
    id: template.id,
    name: template.name,
    description: template.description ?? '',
    page_width_mm: template.page_width_mm,
    page_height_mm: template.page_height_mm,
    background_color: template.background_color ?? '#FFFFFF',
    zones: template.zones.map((zone, index) => ({
      ...makeZone(zone.zone_type ?? zone.type ?? 'text_free', index),
      ...zone,
      id: zoneIdFrom(zone, index),
      zone_type: zone.zone_type ?? zone.type ?? 'text_free',
    })),
  };
}

export function selectInitialTemplate(templates: TemplateRecord[]): EditorTemplate {
  const first = templates[0];
  return first ? cloneTemplateForEditor(first) : blankTemplate();
}

export function stripEditorZone(zone: EditorZone): Zone {
  const { id: _id, ...rest } = zone;
  return rest;
}

export function buildTemplateSavePayload(
  template: EditorTemplate,
): Partial<TemplateRecord> & { zones: Zone[] } {
  const payload: Partial<TemplateRecord> & { zones: Zone[] } = {
    name: template.name.trim(),
    description: template.description.trim(),
    page_width_mm: template.page_width_mm,
    page_height_mm: template.page_height_mm,
    background_color: template.background_color,
    zones: template.zones.map(stripEditorZone),
  };
  if (template.id !== null) payload.id = template.id;
  return payload;
}

export function buildTemplatePreviewRecord(template: EditorTemplate): TemplateRecord {
  return {
    id: template.id ?? 0,
    name: template.name.trim() || 'Anteprima',
    description: template.description,
    page_width_mm: template.page_width_mm,
    page_height_mm: template.page_height_mm,
    background_color: template.background_color,
    zones: template.zones.map(stripEditorZone),
  };
}

export function updateZone(
  zones: EditorZone[],
  id: string,
  patch: Partial<EditorZone>,
): EditorZone[] {
  return zones.map((zone) => (zone.id === id ? { ...zone, ...patch } : zone));
}

export function duplicateZone(zone: EditorZone): EditorZone {
  return {
    ...zone,
    id: nextZoneId(),
    x_mm: zone.x_mm + 5,
    y_mm: zone.y_mm + 5,
  };
}

export function articleLabel(article: Article, index: number): string {
  const code = article['codice_prodotto'];
  const title = article['titolo'];
  const codeText = typeof code === 'string' && code.length > 0 ? code : `Articolo ${index + 1}`;
  const titleText = typeof title === 'string' && title.length > 0 ? ` - ${title}` : '';
  return `${codeText}${titleText}`;
}

export function guideFromSettings(settings: Record<string, string>): EditorGuide {
  return {
    top: Number(settings['margin_top_mm'] ?? 0),
    bottom: Number(settings['margin_bottom_mm'] ?? 0),
    left: Number(settings['margin_left_mm'] ?? 0),
    right: Number(settings['margin_right_mm'] ?? 0),
    width: Number(settings['margin_guide_width'] ?? 1),
    style: settings['margin_guide_style'] ?? 'Continua',
  };
}
