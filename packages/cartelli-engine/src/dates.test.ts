import { describe, expect, it } from 'vitest';
import { applyDateCase, formatDateValue, pad2, parseDateValue } from './dates';

describe('parseDateValue', () => {
  it('parses dd/mm/yyyy', () => {
    const d = parseDateValue('25/12/2024');
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2024, 12, 25]);
  });
  it('parses ISO yyyy-mm-dd', () => {
    const d = parseDateValue('2024-12-25');
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2024, 12, 25]);
  });
});

describe('formatDateValue', () => {
  it('formats Italian long month', () => {
    expect(formatDateValue('25/12/2024', 'dd mese yyyy')).toBe('25 dicembre 2024');
  });
  it('formats short month', () => {
    expect(formatDateValue('25/12/2024', 'dd mon.')).toBe('25 dic.');
  });
  it('defaults to dd/mm/yyyy', () => {
    expect(formatDateValue('2024-01-05')).toBe('05/01/2024');
  });
});

describe('applyDateCase', () => {
  it('uppercases and lowercases', () => {
    expect(applyDateCase('25 dicembre', 'uppercase')).toBe('25 DICEMBRE');
    expect(applyDateCase('25 DICEMBRE', 'lowercase')).toBe('25 dicembre');
    expect(applyDateCase('25 dicembre', 'normal')).toBe('25 dicembre');
  });
});

describe('pad2', () => {
  it('pads single digits', () => {
    expect(pad2(5)).toBe('05');
    expect(pad2(12)).toBe('12');
  });
});
