import { describe, expect, it } from 'vitest';
import { generate } from './engine';
import type { Template, Zone } from './types';

function textZone(overrides: Partial<Zone>): Zone {
  return {
    zone_type: 'title',
    x_mm: 10,
    y_mm: 10,
    w_mm: 100,
    h_mm: 20,
    pad_left: 0,
    pad_right: 0,
    pad_top: 0,
    pad_bottom: 0,
    font_size: 14,
    text_color: '#000000',
    text_align: 'left',
    ...overrides,
  };
}

describe('generate', () => {
  it('produces a valid single-page PDF using standard fonts (no external assets)', async () => {
    const template: Template = {
      page_width_mm: 210,
      page_height_mm: 297,
      background_color: '#ffffff',
      zones: [
        textZone({ zone_type: 'title' }),
        textZone({ zone_type: 'text_free', y_mm: 40, static_text: 'Offerta speciale' }),
      ],
    };
    const article = { titolo: 'Lavatrice LG 8kg' };

    const bytes = await generate(template, article, {});

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(500);
    // PDF magic header "%PDF"
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
  });

  it('renders a placeholder box for image zones when no image resolver is given', async () => {
    const template: Template = {
      page_width_mm: 210,
      page_height_mm: 297,
      zones: [textZone({ zone_type: 'logo', w_mm: 40, h_mm: 20 })],
    };
    const bytes = await generate(template, {}, {});
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
  });

  it('draws an extra text shadow pass for block elements when shadow_enabled', async () => {
    const template: Template = {
      page_width_mm: 210,
      page_height_mm: 297,
      zones: [
        {
          zone_type: 'price_block',
          x_mm: 10,
          y_mm: 10,
          w_mm: 100,
          h_mm: 50,
          pad_left: 0,
          pad_right: 0,
          pad_top: 0,
          pad_bottom: 0,
          font_size: 12,
          blocco_prezzo: 'P',
        },
      ],
    };
    const article = { blocco_prezzo: 'P', prezzo_scontato: '419.00' };
    const element = {
      field: 'prezzo_scontato_int',
      x_mm: 5,
      y_mm: 5,
      w_mm: 60,
      h_mm: 30,
      font_size: 40,
    };
    const withoutShadow = await generate(template, article, {
      price_blocks: {
        P: { bg_w_mm: 100, bg_h_mm: 50, elements_json: JSON.stringify([element]) },
      },
    });
    const withShadow = await generate(template, article, {
      price_blocks: {
        P: {
          bg_w_mm: 100,
          bg_h_mm: 50,
          elements_json: JSON.stringify([
            { ...element, shadow_enabled: true, shadow_color: '#ff0000', shadow_opacity: 0.5 },
          ]),
        },
      },
    });
    expect(Array.from(withShadow.slice(0, 4))).toEqual([0x25, 0x50, 0x44, 0x46]);
    // The shadow pass emits an additional drawText, so the content stream grows.
    expect(withShadow.byteLength).toBeGreaterThan(withoutShadow.byteLength);
  });
});
