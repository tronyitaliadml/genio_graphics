import { describe, expect, it } from 'vitest';
import {
  cleanPriceText,
  discountPercentFloor,
  discountValue,
  fitImageInRect,
  formatPriceDecimal,
  normalizeNum,
  piecesNumber,
  splitPrice,
} from './numeric';

describe('discountValue rounds to cents', () => {
  it('avoids float subtraction noise', () => {
    expect(discountValue(9.9, 7.49)).toBe(2.41);
    expect(discountValue('599,00', '419,00')).toBe(180);
  });
});

describe('cleanPriceText', () => {
  it('strips float noise (4+ trailing decimals)', () => {
    expect(cleanPriceText('8.490000000000001')).toBe('8,49');
    expect(cleanPriceText('12.900000005')).toBe('12,90');
  });
  it('preserves clean prices, thousands and currency', () => {
    expect(cleanPriceText('12,90')).toBe('12,90');
    expect(cleanPriceText('419')).toBe('419');
    expect(cleanPriceText('1.700')).toBe('1.700');
    expect(cleanPriceText('€ 7,49')).toBe('7,49');
  });
});

describe('normalizeNum (Italian/English number parsing)', () => {
  it('treats a single dot group of 3 as thousands', () => {
    expect(normalizeNum('1.700')).toBe(1700);
    expect(normalizeNum('2.499')).toBe(2499);
  });
  it('treats comma as decimal and dots as thousands', () => {
    expect(normalizeNum('1.700,50')).toBe(1700.5);
    expect(normalizeNum('1.299,90')).toBe(1299.9);
  });
  it('keeps a dot with 2 decimals as decimal', () => {
    expect(normalizeNum('419.00')).toBe(419);
    expect(normalizeNum('1.7')).toBe(1.7);
  });
  it('strips currency symbols and whitespace', () => {
    expect(normalizeNum('€ 1.299,90')).toBe(1299.9);
  });
  it('returns NaN for empty / sentinel values', () => {
    expect(Number.isNaN(normalizeNum(''))).toBe(true);
    expect(Number.isNaN(normalizeNum('nan'))).toBe(true);
    expect(Number.isNaN(normalizeNum(null))).toBe(true);
  });
});

describe('splitPrice', () => {
  it('splits integers without decimals', () => {
    expect(splitPrice(419)).toEqual(['419', '']);
  });
  it('pads decimals to two digits', () => {
    expect(splitPrice('1.299,90')).toEqual(['1299', '90']);
    expect(splitPrice(1700.5)).toEqual(['1700', '50']);
  });
});

describe('formatPriceDecimal', () => {
  it('formats with comma decimal separator', () => {
    expect(formatPriceDecimal(1700.5)).toBe('1700,50');
  });
  it('returns empty for null', () => {
    expect(formatPriceDecimal(null)).toBe('');
  });
});

describe('discountValue / discountPercentFloor', () => {
  it('computes positive discount', () => {
    expect(discountValue(1000, 800)).toBe(200);
    expect(discountPercentFloor(1000, 800)).toBe('25');
  });
  it('clamps negative discounts to zero', () => {
    expect(discountValue(800, 1000)).toBe(0);
  });
  it('returns null/empty when inputs are missing', () => {
    expect(discountValue(null, 800)).toBeNull();
    expect(discountPercentFloor(1000, 0)).toBe('');
  });
});

describe('piecesNumber', () => {
  it('extracts the first integer', () => {
    expect(piecesNumber('10 pezzi')).toBe('10');
    expect(piecesNumber('')).toBe('');
  });
});

describe('fitImageInRect', () => {
  it('centers a square inside a wide rect (contain)', () => {
    expect(fitImageInRect(100, 100, 200, 100, 'contain')).toEqual([50, 0, 100, 100]);
  });
  it('returns the full rect for stretch', () => {
    expect(fitImageInRect(100, 100, 200, 100, 'stretch')).toEqual([0, 0, 200, 100]);
  });
});
