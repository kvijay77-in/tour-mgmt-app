import { describe, expect, it, jest } from '@jest/globals';
import { extractActiveTours } from '../tourApi';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

const TOUR = { tourId: 'TOT-2026', name: 'Tour of Tamilnadu 2026', status: 'ACTIVE' };

describe('extractActiveTours', () => {
  it('reads the list response', () => {
    expect(extractActiveTours({ tours: [TOUR, { ...TOUR, tourId: 'TOK-2026' }], count: 2 }))
      .toEqual([TOUR, { ...TOUR, tourId: 'TOK-2026' }]);
  });

  it('still accepts the single-tour response', () => {
    expect(extractActiveTours(TOUR)).toEqual([TOUR]);
  });

  it('returns no tours for empty or malformed payloads', () => {
    expect(extractActiveTours({ tours: [], count: 0 })).toEqual([]);
    expect(extractActiveTours(null)).toEqual([]);
    expect(extractActiveTours({ tours: [{ name: 'no id' }] })).toEqual([]);
  });
});
