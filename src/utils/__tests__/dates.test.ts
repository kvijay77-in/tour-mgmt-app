import { describe, expect, it } from '@jest/globals';
import { buildMonthGrid, daysInMonth, formatIsoDate, parseIsoDate, shiftMonth } from '../dates';

describe('calendar date helpers', () => {
  it('formats and parses YYYY-MM-DD', () => {
    expect(formatIsoDate(2026, 3, 7)).toBe('2026-03-07');
    expect(parseIsoDate('2026-03-07')).toEqual({ year: 2026, month: 3, day: 7 });
  });

  it('rejects invalid dates', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('2026-13-01')).toBeNull();
    expect(parseIsoDate('2026-3-7')).toBeNull();
    expect(parseIsoDate('')).toBeNull();
  });

  it('handles leap years', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
  });

  it('builds weeks starting on Sunday', () => {
    const grid = buildMonthGrid(2026, 12); // 1 Dec 2026 is a Tuesday
    expect(grid[0]).toEqual([null, null, 1, 2, 3, 4, 5]);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid.flat().filter((day) => day !== null)).toHaveLength(31);
  });

  it('shifts months across year boundaries', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 5, -12)).toEqual({ year: 2025, month: 5 });
  });
});
