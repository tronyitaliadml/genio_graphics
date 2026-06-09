import { describe, expect, it } from 'vitest';
import { normalizeZone, ZONE_DEFAULTS } from './normalize';

describe('normalizeZone', () => {
  it('fills required engine defaults', () => {
    const zone = normalizeZone({ zone_type: 'title' });

    expect(zone.zone_type).toBe('title');
    expect(zone.font_name).toBe('Helvetica');
    expect(zone.font_size).toBe(12);
    expect(zone.pad_left).toBe(2);
    expect(zone.pad_right).toBe(2);
    expect(zone.pad_top).toBe(2);
    expect(zone.pad_bottom).toBe(2);
    expect(zone.visible).toBe(true);
  });

  it('converts legacy pixel coordinates to millimeters', () => {
    const zone = normalizeZone({
      type: 'image',
      x: 37.795,
      y: 75.59,
      width: 188.975,
      height: 94.4875,
    });

    expect(zone.zone_type).toBe('image');
    expect(zone.x_mm).toBeCloseTo(10);
    expect(zone.y_mm).toBeCloseTo(20);
    expect(zone.w_mm).toBeCloseTo(50);
    expect(zone.h_mm).toBeCloseTo(25);
  });

  it('preserves explicit millimeter coordinates over legacy pixels', () => {
    const zone = normalizeZone({
      zone_type: 'price',
      x_mm: 12,
      x: 300,
      y_mm: 13,
      y: 300,
      w_mm: 80,
      width: 10,
    });

    expect(zone.x_mm).toBe(12);
    expect(zone.y_mm).toBe(13);
    expect(zone.w_mm).toBe(80);
    expect(zone.h_mm).toBeCloseTo(ZONE_DEFAULTS.height / 3.7795);
  });
});
