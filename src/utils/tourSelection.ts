/**
 * Tour context resolution — decides which tour becomes the app's tour
 * context after sign-in, or whether the user must pick one.
 *
 * Pure logic (no I/O) so the rules are unit-tested in one place.
 * See docs/design/tour-setup.md § Tour context.
 */

import { Tour, TourStatus } from '../types/models';
import type { TourPreference } from '../services/config/tourPreferenceService';

/** Statuses a tour manager may choose with "Show all tours". */
export const SELECTABLE_TOUR_STATUSES: readonly TourStatus[] = [
  TourStatus.PLANNING,
  TourStatus.ACTIVE,
  TourStatus.COMPLETED,
];

/** Writes are allowed only while the tour context is ACTIVE. */
export function isTourReadOnly(tour: Tour | null | undefined): boolean {
  return Boolean(tour) && tour!.status !== TourStatus.ACTIVE;
}

/**
 * Whether event definitions, occurrences and records can be changed: on an
 * ACTIVE tour, or during applicant registration (provisioned PLANNING tour).
 */
export function allowsEventWrites(tour: Tour | null | undefined): boolean {
  if (!tour) return false;
  return tour.status === TourStatus.ACTIVE
    || (tour.status === TourStatus.PLANNING && Boolean(tour.provisionedAt));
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
 *    (A tour manager's remembered tour is valid until it is archived or deleted.)
 * 3. Exactly one active tour: it is used without asking (single-tour behaviour).
 * 4. Otherwise, with several active tours (or a tour manager who may pick any
 *    tour), the user must choose.
 * 5. No tours at all: no tour context (the caller shows the "no active tour" error).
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

  if (input.activeTours.length === 1 && !rememberedUnknown) {
    return { tour: input.activeTours[0], needsSelection: false, resetPreference };
  }
  if (input.activeTours.length === 0 && !rememberedUnknown) {
    return { tour: null, needsSelection: false, resetPreference };
  }
  return { tour: null, needsSelection: true, resetPreference };
}
