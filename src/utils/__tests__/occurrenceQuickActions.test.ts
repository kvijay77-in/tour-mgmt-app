import { describe, expect, it } from '@jest/globals';
import { OccurrenceStatus } from '../../types/models';
import { getQuickActions } from '../occurrenceQuickActions';

const ALLOWED = { canManageOccurrences: true, canWriteEvents: true };
const PLANNED = {
  status: OccurrenceStatus.PLANNED,
  date: '2026-02-01',
  startDate: '2026-02-01',
  endDate: '2026-02-05',
};

describe('getQuickActions', () => {
  it('offers Start only inside the window of a planned occurrence', () => {
    expect(getQuickActions(PLANNED, '2026-02-01', ALLOWED, true).actions).toEqual(['start']);
    expect(getQuickActions(PLANNED, '2026-02-05', ALLOWED, true).actions).toEqual(['start']);
    expect(getQuickActions(PLANNED, '2026-01-31', ALLOWED, true).actions).toEqual([]);
    expect(getQuickActions(PLANNED, '2026-02-06', ALLOWED, true).actions).toEqual([]);
  });

  it('offers Complete and Cancel while active, and nothing once closed', () => {
    const active = { ...PLANNED, status: OccurrenceStatus.ACTIVE };
    expect(getQuickActions(active, '2026-03-01', ALLOWED, true)).toEqual({
      actions: ['complete', 'cancel'],
      disabled: false,
    });
    const completed = { ...PLANNED, status: OccurrenceStatus.COMPLETED };
    expect(getQuickActions(completed, '2026-02-01', ALLOWED, true).actions).toEqual([]);
  });

  it('needs the occurrence permission', () => {
    const result = getQuickActions(PLANNED, '2026-02-01', { ...ALLOWED, canManageOccurrences: false }, true);
    expect(result.actions).toEqual([]);
  });

  it('is disabled offline and on read-only tours', () => {
    expect(getQuickActions(PLANNED, '2026-02-01', ALLOWED, false).disabled).toBe(true);
    expect(getQuickActions(PLANNED, '2026-02-01', { ...ALLOWED, canWriteEvents: false }, true).disabled).toBe(true);
  });
});
