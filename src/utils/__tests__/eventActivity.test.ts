import { describe, expect, it } from '@jest/globals';
import {
  getEffectiveActivityEnabled,
  getEffectiveSelfServiceAllowed,
} from '../eventActivity';

describe('eventActivity', () => {
  it('treats skipped overrides as disabled', () => {
    expect(getEffectiveActivityEnabled({ enabled: true }, { activityId: 'ACT-001', skipped: true })).toBe(false);
  });

  it('keeps explicit enabled override when not skipped', () => {
    expect(getEffectiveActivityEnabled({ enabled: false }, { activityId: 'ACT-001', enabled: true })).toBe(true);
  });

  describe('self-service gate model', () => {
    const allowed = (
      event?: boolean,
      activity?: boolean,
      occurrence?: boolean | null,
      override?: boolean | null,
    ) => getEffectiveSelfServiceAllowed(
      { selfServiceAllowed: event },
      { selfServiceAllowed: activity },
      { selfServiceAllowed: occurrence },
      { selfServiceAllowed: override },
    );

    it('needs the activity value, else the event value, to be true', () => {
      expect(allowed(true)).toBe(true);
      expect(allowed(undefined, true)).toBe(true);
      expect(allowed()).toBe(false);
    });

    it('lets an explicit false at any level win', () => {
      expect(allowed(false, true)).toBe(false);
      expect(allowed(true, false)).toBe(false);
      expect(allowed(true, true, false)).toBe(false);
      expect(allowed(true, true, null, false)).toBe(false);
      expect(allowed(true, true, true, false)).toBe(false);
    });

    it('does not let an occurrence or override switch self-service on', () => {
      expect(allowed(undefined, undefined, true)).toBe(false);
      expect(allowed(undefined, undefined, null, true)).toBe(false);
    });

    it.each(['SET_STATUS', 'ALLOCATE_RIDER_ID'] as const)('denies the staff-only effect %s', (effect) => {
      expect(getEffectiveSelfServiceAllowed(
        { selfServiceAllowed: true },
        { selfServiceAllowed: true, effect },
      )).toBe(false);
    });
  });
});
