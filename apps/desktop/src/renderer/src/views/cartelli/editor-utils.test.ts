import type { TemplateRecord } from '@open-codesign/cartelli-engine';
import { describe, expect, it } from 'vitest';
import {
  buildTemplateSavePayload,
  cloneTemplateForEditor,
  duplicateZone,
  guideFromSettings,
  makeZone,
} from './editor-utils';

const template: TemplateRecord = {
  id: 7,
  name: 'Base',
  description: 'A4',
  page_width_mm: 210,
  page_height_mm: 297,
  background_color: '#FFFFFF',
  zones: [
    {
      zone_type: 'title',
      x_mm: 10,
      y_mm: 12,
      w_mm: 60,
      h_mm: 20,
      pad_left: 2,
      pad_right: 2,
      pad_top: 2,
      pad_bottom: 2,
      font_size: 18,
    },
  ],
};

describe('cloneTemplateForEditor', () => {
  it('adds stable editor ids without losing zone data', () => {
    const draft = cloneTemplateForEditor(template);

    expect(draft.id).toBe(7);
    expect(draft.zones[0]?.id).toBe('zone-1');
    expect(draft.zones[0]?.zone_type).toBe('title');
    expect(draft.zones[0]?.font_size).toBe(18);
  });
});

describe('buildTemplateSavePayload', () => {
  it('strips editor-only ids before saving', () => {
    const zone = makeZone('flash');
    const payload = buildTemplateSavePayload({
      id: null,
      name: ' Nuovo ',
      description: '',
      page_width_mm: 210,
      page_height_mm: 297,
      background_color: '#FFFFFF',
      zones: [zone],
    });

    expect(payload.name).toBe('Nuovo');
    expect((payload.zones[0] as { id?: unknown } | undefined)?.id).toBeUndefined();
  });
});

describe('duplicateZone', () => {
  it('offsets the duplicate while keeping the original unchanged', () => {
    const zone = makeZone('logo');
    const duplicated = duplicateZone(zone);

    expect(duplicated.id).not.toBe(zone.id);
    expect(duplicated.x_mm).toBe(zone.x_mm + 5);
    expect(zone.x_mm).toBe(18);
  });
});

describe('guideFromSettings', () => {
  it('projects margin settings into numeric guide values', () => {
    expect(
      guideFromSettings({
        margin_top_mm: '8',
        margin_bottom_mm: '9',
        margin_left_mm: '10',
        margin_right_mm: '11',
        margin_guide_width: '2',
        margin_guide_style: 'Tratteggiata',
      }),
    ).toEqual({
      top: 8,
      bottom: 9,
      left: 10,
      right: 11,
      width: 2,
      style: 'Tratteggiata',
    });
  });
});
