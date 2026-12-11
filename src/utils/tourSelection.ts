/**
 * Tour context resolution — decides which tour becomes the app's tour
 * context after sign-in, or whether the user must pick one.
 *
 * Pure logic (no I/O) so the rules are unit-tested in one place.
 * See docs/design/tour-setup.md § Tour context.
 */

import { Tour, TourStatus } from '../types/models';
import type { TourPreference } from '../services/config/tourPreferenceService';

/** Statuses a tour manager may choose. */
export const SELECTABLE_TOUR_STATUSES: readonly TourStatus[] = [
  TourStatus.PLANNING,
  TourStatus.OPEN,
  TourStatus.ACTIVE,
  TourStatus.COMPLETED,
];

type TourState = Pick<Tour, 'status' | 'provisionedAt'> | null | undefined;

/**
 * A tour being prepared: OPEN, or PLANNING once provisioned. Everything can be
 * changed except ride-day actions (check-ins, ride and pit-stop status, rider
 * exit and baggage release).
 */
export function isPreparationTour(tour: TourState): boolean {
  if (!tour) return false;
  return tour.status === TourStatus.OPEN
    || (tour.status === TourStatus.PLANNING && Boolean(tour.provisionedAt));
}

/** No changes at all: the tour is neither ACTIVE nor being prepared. */
export function isTourReadOnly(tour: TourState): boolean {
  return Boolean(tour) && tour!.status !== TourStatus.ACTIVE && !isPreparationTour(tour);
}

/** Whether event definitions, occurrences and records can be changed. */
export function allowsEventWrites(tour: TourState): boolean {
  return Boolean(tour) && !isTourReadOnly(tour);
}

/** Applicant records are accepted by the backend only on an OPEN tour. */
export function allowsApplicantWrites(tour: TourState): boolean {
  return tour?.status === TourStatus.OPEN;
}

/** Ride definitions can be added and changed before and during the tour. */
export function allowsRideDefinitions(tour: TourState): boolean {
  return tour?.status === TourStatus.PLANNING
    || tour?.status === TourStatus.OPEN
    || tour?.status === TourStatus.ACTIVE;
}

/** Screens and actions that are switched off for some tour statuses. */
export type TourFeature = 'rideDay' | 'rideStatus' | 'riderExit' | 'hotelAllocation';

/**
 * Whether a feature is enabled on the tour context: on an ACTIVE tour only,
 * except that Ride Day stays open on a COMPLETED tour to view its history.
 * With no tour context nothing is switched off.
 */
export function isTourFeatureAvailable(tour: TourState, feature: TourFeature): boolean {
  if (!tour || tour.status === TourStatus.ACTIVE) return true;
  return feature === 'rideDay' && tour.status === TourStatus.COMPLETED;
}

export function isSelectableTour(tour: Tour): boolean {
  return SELECTABLE_TOUR_STATUSES.includes(tour.status);
}

/**
 * What is known about a tour that is not in the active list (a tour manager's
 * saved or current non-active tour): the tour itself, 'missing' when the
 * server says it no longer exists, or 'unknown' when it could not be checked
 * (offline, server error).
 */
export type TourLookup = Tour | 'missing' | 'unknown';

export interface ResolveTourInput {
  activeTours: Tour[];
  /** The OPEN tours, for tour managers (empty or absent for everyone else) */
  openTours?: Tour[];
  preference: TourPreference;
  /** True for tour managers (ADMINISTRATOR / SUPER_USER) */
  canViewAllTours: boolean;
  /** The tour selected in this session, if any (kept on refresh) */
  currentTourId?: string | null;
  /** Lookup results for remembered/current tours missing from activeTours */
  lookups?: Readonly<Record<string, TourLookup>>;
}

export interface TourResolution {
  /** The tour context, or null when the user must choose (or there is none) */
  tour: Tour | null;
  /** True when the user must pick a tour before using the app */
  needsSelection: boolean;
  /** True when the saved preference is no longer valid and must be cleared */
  resetPreference: boolean;
}

/** IDs not in the active list that resolveTourContext would need looked up. */
export function tourIdsToLookUp(input: Omit<ResolveTourInput, 'lookups'>): string[] {
  if (!input.canViewAllTours) return [];
  const activeIds = new Set(input.activeTours.map((tour) => tour.tourId));
  const ids = [input.currentTourId, input.preference.tourId].filter(
    (id): id is string => Boolean(id) && !activeIds.has(id as string),
  );
  return [...new Set(ids)];
}

type Candidate = { kind: 'ok'; tour: Tour } | { kind: 'invalid' } | { kind: 'unknown' };

function findCandidate(tourId: string, input: ResolveTourInput): Candidate {
  const active = input.activeTours.find((tour) => tour.tourId === tourId);
  if (active) return { kind: 'ok', tour: active };
  // Everyone else may only use active tours.
  if (!input.canViewAllTours) return { kind: 'invalid' };

  const lookup = input.lookups?.[tourId] ?? 'unknown';
  if (lookup === 'unknown') return { kind: 'unknown' };
  if (lookup === 'missing' || !isSelectableTour(lookup)) return { kind: 'invalid' };
  return { kind: 'ok', tour: lookup };
}

/**
 * Rules, applied in order:
 * 1. A tour already selected in this session is kept while it is still valid.
 * 2. A remembered tour (LAST / DEFAULT) is used while it is still valid.
 *    A remembered tour that is no longer valid resets the preference to ASK.
 *    (A tour manager's remembered tour is valid until it is cancelled, archived
 *    or deleted.)
 * 3. Exactly one active tour and no OPEN tour to offer: it is used without
 *    asking (single-tour behaviour).
 * 4. No active and no OPEN tour: no tour context (the caller shows the "no
 *    active tour" error).
 * 5. Otherwise (several active tours, or a tour manager with an OPEN tour) the
 *    user must choose.
 */
export function resolveTourContext(input: ResolveTourInput): TourResolution {
  if (input.currentTourId) {
    const current = findCandidate(input.currentTourId, input);
    if (current.kind === 'ok') return { tour: current.tour, needsSelection: false, resetPreference: false };
  }

  let resetPreference = false;
  let rememberedUnknown = false;
  if (input.preference.mode !== 'ASK' && input.preference.tourId) {
    const remembered = findCandidate(input.preference.tourId, input);
    if (remembered.kind === 'ok') {
      return { tour: remembered.tour, needsSelection: false, resetPreference: false };
    }
    if (remembered.kind === 'invalid') resetPreference = true;
    else rememberedUnknown = true;
  }

  const hasOpenTours = input.canViewAllTours && Boolean(input.openTours?.length);

  if (input.activeTours.length === 1 && !hasOpenTours && !rememberedUnknown) {
    return { tour: input.activeTours[0], needsSelection: false, resetPreference };
  }
  if (input.activeTours.length === 0 && !hasOpenTours && !rememberedUnknown) {
    return { tour: null, needsSelection: false, resetPreference };
  }
  return { tour: null, needsSelection: true, resetPreference };
}
