import { describe, expect, it } from '@jest/globals';
import {
  activityWindow,
  DATE_WINDOW_MESSAGES,
  formatWindow,
  getUtcToday,
  isWithinWindow,
  occurrenceWindow,
  validateDateRange,
} from '../eventWindows';

const occurrence = { date: '2026-12-01', startDate: '2026-12-01', endDate: '2026-12-31' };

describe('eventWindows', () => {
  it('falls back to the single date for old occurrences', () => {
    expect(occurrenceWindow({ date: '2026-12-01' })).toEqual({ opensOn: '2026-12-01', closesOn: '2026-12-01' });
  });

  it('resolves override, then activity, then occurrence', () => {
    const activity = { opensOn: '2026-12-05', closesOn: '2026-12-20' };
    expect(activityWindow(occurrence, {})).toEqual({ opensOn: '2026-12-01', closesOn: '2026-12-31' });
    expect(activityWindow(occurrence, activity)).toEqual({ opensOn: '2026-12-05', closesOn: '2026-12-20' });
    expect(activityWindow(occurrence, activity, { closesOn: '2026-12-25' }))
      .toEqual({ opensOn: '2026-12-05', closesOn: '2026-12-25' });
  });

  it('clips to the occurrence window', () => {
    expect(activityWindow(occurrence, { opensOn: '2026-11-01', closesOn: '2027-01-31' }))
      .toEqual({ opensOn: '2026-12-01', closesOn: '2026-12-31' });
  });

  it('includes both ends of a window', () => {
    const window = { opensOn: '2026-12-05', closesOn: '2026-12-06' };
    expect(isWithinWindow('2026-12-05', window)).toBe(true);
    expect(isWithinWindow('2026-12-06', window)).toBe(true);
    expect(isWithinWindow('2026-12-07', window)).toBe(false);
    expect(formatWindow(window)).toBe('2026-12-05 to 2026-12-06');
  });

  it('uses the UTC date', () => {
    expect(getUtcToday(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-10');
  });

  it('validates ranges and their bounds', () => {
    expect(validateDateRange('', '')).toBeNull();
    expect(validateDateRange('', '', { required: true })).toBe(DATE_WINDOW_MESSAGES.REQUIRED);
    expect(validateDateRange('2026-13-01', '')).toBe(DATE_WINDOW_MESSAGES.FORMAT);
    expect(validateDateRange('2026-12-02', '2026-12-01')).toBe(DATE_WINDOW_MESSAGES.ORDER);
    expect(validateDateRange('2026-11-30', '', {
      within: { opensOn: '2026-12-01', closesOn: '2026-12-31' },
      withinLabel: 'event',
    })).toBe('Dates must be inside the event dates (2026-12-01 to 2026-12-31).');
  });
});
