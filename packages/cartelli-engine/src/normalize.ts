import type { ImageFit } from './numeric';
import type { Zone } from './types';

const MM_TO_PX = 3.7795;

export type RawZone = Partial<Zone> & {
  [key: string]: unknown;
  x?: unknown;
  y?: unknown;
  width?: unknown;
  height?: unknown;
  unit?: unknown;
  locked?: unknown;
  img_ratio?: unknown;
};

export const ZONE_DEFAULTS = {
  x: 10,
  y: 10,
  width: 60,
  height: 30,
  unit: 'px',
  product_index: 1,
  static_text: '',
  font_name: 'Helvetica',
  font_size: 12,
  font_bold: false,
  font_italic: false,
  text_color: '#000000',
  text_align: 'left',
  line_spacing: 1.2,
  date_format: 'dd/mm/yyyy',
  date_text_case: 'normal',
  text_shadow_enabled: false,
  text_shadow_dx: 1,
  text_shadow_dy: 1,
  text_shadow_color: '#000000',
  text_shadow_opacity: 0.35,
  bg_color: '',
  bg_opacity: 1,
  border_color: '',
  border_width: 0,
  border_radius: 0,
  image_fit: 'contain' as ImageFit,
  image_path: '',
  logo_align: 'center',
  logo_fixed_height_mm: 0,
  pad_top: 2,
  pad_bottom: 2,
  pad_left: 2,
  pad_right: 2,
  price_bg_png: '',
  rate_keyword: '',
  rate_count: 12,
  bollino_id: 0,
  bullet_char: '•',
  bullet_spacing: 1.4,
  locked: false,
  visible: true,
  img_ratio: 0,
  content_data: {},
} satisfies RawZone;

function numberFrom(raw: RawZone, mmKey: string, pxKey: string, def: number): number {
  const mmValue = raw[mmKey];
  if (mmValue != null) return Number(mmValue);
  const pxValue = raw[pxKey];
  return pxValue != null ? Number(pxValue) / MM_TO_PX : def;
}

export function normalizeZone(raw: RawZone): Zone {
  const z = { ...ZONE_DEFAULTS, ...raw };
  const zoneType = raw.zone_type || raw.type || z.type;
  if (zoneType) z.zone_type = zoneType;
  z.x_mm = numberFrom(raw, 'x_mm', 'x', ZONE_DEFAULTS.x / MM_TO_PX);
  z.y_mm = numberFrom(raw, 'y_mm', 'y', ZONE_DEFAULTS.y / MM_TO_PX);
  z.w_mm = numberFrom(raw, 'w_mm', 'width', ZONE_DEFAULTS.width / MM_TO_PX);
  z.h_mm = numberFrom(raw, 'h_mm', 'height', ZONE_DEFAULTS.height / MM_TO_PX);
  return z as Zone;
}
