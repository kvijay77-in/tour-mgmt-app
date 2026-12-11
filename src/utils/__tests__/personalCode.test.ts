import { describe, expect, it } from '@jest/globals';
import type { IdCodeFormatConfig } from '../../types/config';
import { normalizePersonalCode, personalCodeHint, validatePersonalCode } from '../personalCode';

const SUBSTRING: IdCodeFormatConfig = {
  method: 'SUBSTRING',
  idCode: { startPosition: 0, length: 6 },
  idCodeType: { startPosition: 0, length: 2 },
  personalCode: { startPosition: 2, length: 4 },
};

describe('personalCode', () => {
  it('trims and upper-cases', () => {
    expect(normalizePersonalCode(' d157 ')).toBe('D157');
  });

  it('takes the length from a SUBSTRING format', () => {
    expect(personalCodeHint(SUBSTRING)).toBe('4 letters or digits.');
    expect(validatePersonalCode('D157', SUBSTRING)).toBeNull();
    expect(validatePersonalCode('D15', SUBSTRING)).toBe('Enter 4 letters or digits.');
  });

  it('allows up to 20 characters without a fixed length', () => {
    expect(personalCodeHint(null)).toBe('Up to 20 letters or digits.');
    expect(validatePersonalCode('A'.repeat(20), null)).toBeNull();
    expect(validatePersonalCode('A'.repeat(21), null)).not.toBeNull();
    expect(validatePersonalCode('D-1', null)).not.toBeNull();
    expect(validatePersonalCode('', null)).not.toBeNull();
  });
});
