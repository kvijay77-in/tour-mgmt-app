import { describe, expect, it } from '@jest/globals';
import { Tour, TourStatus } from '../../types/models';
import { isTourReadOnly, resolveTourContext, tourIdsToLookUp } from '../tourSelection';
import type { TourPreference } from '../../services/config/tourPreferenceService';

function tour(tourId: string, status: TourStatus = TourStatus.ACTIVE): Tour {
  return {
    tourId,
    name: `Tour ${tourId}`,
    startDate: '2026-02-01',
    endDate: '2026-02-08',
    rideCount: 8,
    status,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as Tour;
}

const ASK: TourPreference = { mode: 'ASK', tourId: null };
const A = tour('A');
const B = tour('B');

describe('resolveTourContext', () => {
  it('uses the only active tour without asking', () => {
    expect(resolveTourContext({ activeTours: [A], preference: ASK, canViewAllTours: false }))
      .toEqual({ tour: A, needsSelection: false, resetPreference: false });
  });

  it('has no tour context when there are no active tours', () => {
    expect(resolveTourContext({ activeTours: [], preference: ASK, canViewAllTours: false }))
      .toEqual({ tour: null, needsSelection: false, resetPreference: false });
  });

  it('asks when several tours are active and nothing is remembered', () => {
    expect(resolveTourContext({ activeTours: [A, B], preference: ASK, canViewAllTours: false }))
      .toEqual({ tour: null, needsSelection: true, resetPreference: false });
  });

  it.each(['LAST', 'DEFAULT'] as const)('uses the remembered tour (%s) while it is active', (mode) => {
    expect(resolveTourContext({ activeTours: [A, B], preference: { mode, tourId: 'B' }, canViewAllTours: false }))
      .toEqual({ tour: B, needsSelection: false, resetPreference: false });
  });

  it('resets the preference and asks when the remembered tour is no longer active', () => {
    expect(resolveTourContext({
      activeTours: [A, B],
      preference: { mode: 'DEFAULT', tourId: 'OLD' },
      canViewAllTours: false,
    })).toEqual({ tour: null, needsSelection: true, resetPreference: true });
  });

  it('resets the preference and uses the single active tour when the remembered one is gone', () => {
    expect(resolveTourContext({
      activeTours: [A],
      preference: { mode: 'LAST', tourId: 'OLD' },
      canViewAllTours: false,
    })).toEqual({ tour: A, needsSelection: false, resetPreference: true });
  });

  it('keeps the tour selected in this session on refresh', () => {
    expect(resolveTourContext({
      activeTours: [A, B],
      preference: { mode: 'DEFAULT', tourId: 'A' },
      canViewAllTours: false,
      currentTourId: 'B',
    })).toEqual({ tour: B, needsSelection: false, resetPreference: false });
  });

  it('drops a session tour that is no longer active', () => {
    expect(resolveTourContext({
      activeTours: [A, B],
      preference: ASK,
      canViewAllTours: false,
      currentTourId: 'OLD',
    })).toEqual({ tour: null, needsSelection: true, resetPreference: false });
  });

  describe('tour managers', () => {
    const completed = tour('C', TourStatus.COMPLETED);

    it("uses a remembered non-active tour until it is archived or deleted", () => {
      expect(resolveTourContext({
        activeTours: [A, B],
        preference: { mode: 'DEFAULT', tourId: 'C' },
        canViewAllTours: true,
        lookups: { C: completed },
      })).toEqual({ tour: completed, needsSelection: false, resetPreference: false });
    });

    it.each([
      ['archived', tour('C', TourStatus.ARCHIVED)],
      ['deleted', 'missing' as const],
    ])('resets a remembered tour that was %s', (_label, lookup) => {
      expect(resolveTourContext({
        activeTours: [A, B],
        preference: { mode: 'DEFAULT', tourId: 'C' },
        canViewAllTours: true,
        lookups: { C: lookup },
      })).toEqual({ tour: null, needsSelection: true, resetPreference: true });
    });

    it('asks without resetting when the remembered tour could not be checked', () => {
      expect(resolveTourContext({
        activeTours: [A],
        preference: { mode: 'LAST', tourId: 'C' },
        canViewAllTours: true,
        lookups: { C: 'unknown' },
      })).toEqual({ tour: null, needsSelection: true, resetPreference: false });
    });

    it('only looks up tours missing from the active list', () => {
      expect(tourIdsToLookUp({
        activeTours: [A],
        preference: { mode: 'DEFAULT', tourId: 'C' },
        canViewAllTours: true,
        currentTourId: 'A',
      })).toEqual(['C']);
      expect(tourIdsToLookUp({
        activeTours: [A],
        preference: { mode: 'DEFAULT', tourId: 'C' },
        canViewAllTours: false,
      })).toEqual([]);
    });
  });
});

describe('isTourReadOnly', () => {
  it('is read-only for any status but ACTIVE', () => {
    expect(isTourReadOnly(A)).toBe(false);
    expect(isTourReadOnly(tour('P', TourStatus.PLANNING))).toBe(true);
    expect(isTourReadOnly(tour('C', TourStatus.COMPLETED))).toBe(true);
    expect(isTourReadOnly(null)).toBe(false);
  });
});
