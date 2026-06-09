// Data model shared by the cartelli PDF engine. Mirrors the SQLite/JSON shapes
// produced by the editor and import pipeline. All I/O is injectable so the same
// engine runs in the Electron main process and (later) in the renderer.

import type { ImageFit } from './numeric';

export interface CartelliLogger {
  warn(message: string): void;
}

export interface EngineIO {
  readFile(path: string): Promise<Uint8Array | null> | Uint8Array | null;
}

export interface Bollino {
  id?: number;
  keywords_json?: string;
  mode?: string;
  image_path?: string;
  img_w_mm?: number;
  img_h_mm?: number;
}

export interface BlockElement {
  field?: string;
  static_text?: string;
  z_index?: number;
  x_mm?: number;
  y_mm?: number;
  w_mm?: number;
  h_mm?: number;
  font_size?: number;
  color?: string;
  font_name?: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  stroke_width?: number;
  stroke_color?: string;
  shadow_enabled?: boolean;
  shadow_dx?: number;
  shadow_dy?: number;
  shadow_blur?: number;
  shadow_color?: string;
  shadow_opacity?: number;
}

export interface PriceBlock {
  background_png_path?: string;
  bg_w_mm?: number;
  bg_h_mm?: number;
  elements_json?: string;
}

export type RateBlock = PriceBlock;

export interface Zone {
  zone_type?: string;
  type?: string;
  x_mm: number;
  y_mm: number;
  w_mm: number;
  h_mm: number;
  pad_left: number;
  pad_right: number;
  pad_top: number;
  pad_bottom: number;
  visible?: boolean;
  product_index?: number | string;
  font_size: number;
  font_name?: string;
  font_bold?: boolean;
  font_italic?: boolean;
  line_spacing?: number;
  text_color?: string;
  text_align?: 'left' | 'center' | 'right';
  text_shadow_enabled?: boolean;
  text_shadow_color?: string;
  text_shadow_dx?: number;
  text_shadow_dy?: number;
  bullet_char?: string;
  bullet_spacing?: number;
  bg_color?: string;
  bg_opacity?: number;
  border_width?: number;
  border_color?: string;
  image_path?: string;
  image_fit?: ImageFit;
  logo_fixed_height_mm?: number;
  logo_align?: 'left' | 'center' | 'right';
  bollino_id?: number | string;
  blocco_prezzo?: string;
  rate_keyword?: string;
  rate_count?: number | string;
  content_data?: { text?: string; rate_keyword?: string } & Record<string, unknown>;
  static_text?: string;
  date_format?: string;
  date_text_case?: string;
  internal_overrides?: Record<number, Partial<BlockElement>>;
}

export interface Template {
  page_width_mm: number;
  page_height_mm: number;
  background_color?: string;
  zones: Zone[];
}

export type Article = Record<string, unknown>;

export interface SharedContext {
  io?: EngineIO;
  loadFont?: (name: string) => Promise<Uint8Array | null> | Uint8Array | null;
  bollini?: Bollino[];
  getMaster?: (codice: string) => Record<string, unknown> | null | undefined;
  getPriceBlock?: (kw: string) => PriceBlock | null | undefined;
  getRateBlock?: (kw: string) => RateBlock | null | undefined;
  price_blocks?: Record<string, PriceBlock>;
  rate_blocks?: Record<string, RateBlock>;
  findLogo?: (categoria: string) => string | null | undefined;
  findProductImage?: (codice: string) => string | null | undefined;
  logger?: CartelliLogger;
}
