import { describe, expect, it } from '@jest/globals';
import { formatPaise, paiseInWords, rupeesToPaise } from '../money';

describe('rupeesToPaise', () => {
  it.each([
    ['25000', 2500000],
    ['25,000', 2500000],
    ['1,23,456.78', 12345678],
    [' 1500.5 ', 150050],
    ['0.01', 1],
    ['0', 0],
    // Would drift with floating-point multiplication
    ['1.15', 115],
    ['4.35', 435],
  ])('converts %s', (input, paise) => {
    expect(rupeesToPaise(input)).toBe(paise);
  });

  it.each([
    '', ' ', '-5', '+5', '1.234', '1.', '.5', '1,5', '1,0000', '100,000', '1,000,000',
    '1000,000', ',100', '100,', '1.000,50', '₹100', '1e3', 'abc', '99999999999999999',
  ])('rejects "%s"', (input) => {
    expect(rupeesToPaise(input)).toBeNull();
  });
});

describe('formatPaise', () => {
  it.each([
    [0, '₹0.00'],
    [5, '₹0.05'],
    [100, '₹1.00'],
    [99999, '₹999.99'],
    [100000, '₹1,000.00'],
    [2500000, '₹25,000.00'],
    [12345678, '₹1,23,456.78'],
    [1234567890, '₹1,23,45,678.90'],
    [-150000, '-₹1,500.00'],
  ])('formats %i', (paise, text) => {
    expect(formatPaise(paise)).toBe(text);
  });
});

describe('paiseInWords', () => {
  it.each([
    [100, 'Rupees one only'],
    [150050, 'Rupees one thousand five hundred and fifty paise only'],
    [12345678, 'Rupees one lakh twenty-three thousand four hundred fifty-six and seventy-eight paise only'],
    [2_50_00_000_00, 'Rupees two crore fifty lakh only'],
    [50, 'Fifty paise only'],
    [0, 'Rupees zero only'],
  ])('writes %d', (paise, words) => {
    expect(paiseInWords(paise)).toBe(words);
  });
});
