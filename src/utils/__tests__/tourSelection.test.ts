import { describe, expect, it } from '@jest/globals';
import { Tour, TourStatus } from '../../types/models';
import {
  isTourFeatureAvailable,
  allowsApplicantWrites,
  allowsRideDefinitions,
  isSelectableTour,
  isTourReadOnly,
  resolveTourContext,
  tourIdsToLookUp,
} from '../tourSelection';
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

  it('asks a tour manager when there is an open tour besides the active one', () => {
    const openTours = [tour('O', TourStatus.OPEN)];
    expect(resolveTourContext({ activeTours: [A], openTours, preference: ASK, canViewAllTours: true }))
      .toEqual({ tour: null, needsSelection: true, resetPreference: false });
    expect(resolveTourContext({ activeTours: [], openTours, preference: ASK, canViewAllTours: true }))
      .toEqual({ tour: null, needsSelection: true, resetPreference: false });
    expect(resolveTourContext({ activeTours: [A], openTours, preference: ASK, canViewAllTours: false }))
      .toEqual({ tour: A, needsSelection: false, resetPreference: false });
    expect(resolveTourContext({ activeTours: [A], openTours, preference: { mode: 'DEFAULT', tourId: 'A' }, canViewAllTours: true }))
      .toEqual({ tour: A, needsSelection: false, resetPreference: false });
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

    it('uses a remembered non-active tour until it is cancelled, archived or deleted', () => {
      expect(resolveTourContext({
        activeTours: [A, B],
        preference: { mode: 'DEFAULT', tourId: 'C' },
        canViewAllTours: true,
        lookups: { C: completed },
      })).toEqual({ tour: completed, needsSelection: false, resetPreference: false });
    });

    it.each([
      ['archived', tour('C', TourStatus.ARCHIVED)],
      ['cancelled', tour('C', TourStatus.CANCELLED)],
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

describe('tour status rules', () => {
  const provisioned = (status: TourStatus) => ({ status, provisionedAt: '2026-11-01T00:00:00Z' });

  it('offers every status but ARCHIVED, PROVISIONING and CANCELLED for selection', () => {
    const selectable = Object.values(TourStatus).filter((status) => isSelectableTour(tour('T', status)));
    expect(selectable).toEqual([TourStatus.PLANNING, TourStatus.OPEN, TourStatus.ACTIVE, TourStatus.COMPLETED]);
  });

  it('is writable when active, open or provisioned in planning', () => {
    expect(isTourReadOnly(A)).toBe(false);
    expect(isTourReadOnly(tour('O', TourStatus.OPEN))).toBe(false);
    expect(isTourReadOnly(provisioned(TourStatus.PLANNING))).toBe(false);
    expect(isTourReadOnly(tour('P', TourStatus.PLANNING))).toBe(true);
    expect(isTourReadOnly(tour('C', TourStatus.COMPLETED))).toBe(true);
    expect(isTourReadOnly(tour('X', TourStatus.CANCELLED))).toBe(true);
    expect(isTourReadOnly(null)).toBe(false);
  });

  it('accepts applicant records on an open tour only', () => {
    const allowed = Object.values(TourStatus).filter((status) => allowsApplicantWrites(provisioned(status)));
    expect(allowed).toEqual([TourStatus.OPEN]);
  });

  it('allows ride definitions in planning, open and active', () => {
    const allowed = Object.values(TourStatus).filter((status) => allowsRideDefinitions(provisioned(status)));
    expect(allowed).toEqual([TourStatus.PLANNING, TourStatus.OPEN, TourStatus.ACTIVE]);
  });
});

describe('isTourFeatureAvailable', () => {
  const features = ['rideDay', 'rideStatus', 'riderExit', 'hotelAllocation'] as const;
  const enabled = (status: TourStatus) =>
    features.filter((feature) => isTourFeatureAvailable(tour('T1', status), feature));

  it('enables everything on an active tour and without a tour context', () => {
    expect(enabled(TourStatus.ACTIVE)).toEqual([...features]);
    expect(features.every((feature) => isTourFeatureAvailable(null, feature))).toBe(true);
  });

  it('disables them all on planning and open tours', () => {
    expect(enabled(TourStatus.PLANNING)).toEqual([]);
    expect(enabled(TourStatus.OPEN)).toEqual([]);
  });

  it('keeps only Ride Day on a completed tour', () => {
    expect(enabled(TourStatus.COMPLETED)).toEqual(['rideDay']);
  });
});
