/**
 * Tour write guard — what may be changed while the tour context is not ACTIVE.
 *
 * - Preparation tour (OPEN, or provisioned PLANNING): everything except
 *   ride-day actions. Applicant activity reminders need an OPEN tour.
 * - Ride definitions can also be saved on any PLANNING tour; the backend
 *   rejects them until it is provisioned.
 * - Any other status (e.g. COMPLETED): read-only.
 *
 * TourContext sets the guarded tour; apiClient refuses matching writes before
 * they leave the device, and local capture calls assertTourWritable() (events)
 * or assertRideDayAllowed() (check-ins) before queuing anything.
 *
 * Tour administration stays allowed: create/update tour (/v1/tours),
 * provision and archive.
 *
 * No imports from apiClient (it imports this module).
 */

import type { Tour } from '../../types/models';
import { allowsApplicantWrites, allowsRideDefinitions, isTourReadOnly } from '../../utils/tourSelection';

export const TOUR_READ_ONLY_ERROR_CODE = 'TOUR_READ_ONLY';

interface GuardedTour {
  tourId: string;
  status: string;
  provisionedAt?: string;
}

let guardedTour: GuardedTour | null = null;

/** Set by TourContext: the selected tour when it is not ACTIVE, otherwise null. */
export function setGuardedTour(tour: GuardedTour | null): void {
  guardedTour = tour
    ? { tourId: tour.tourId, status: tour.status, provisionedAt: tour.provisionedAt }
    : null;
}

function isReadOnly(tour: GuardedTour): boolean {
  return isTourReadOnly(tour as Pick<Tour, 'status' | 'provisionedAt'>);
}

function readOnlyMessage(tour: GuardedTour): string {
  return `This tour is ${tour.status.toLowerCase()} and read-only. Changes are not allowed.`;
}

/** Why a ride-day action is refused on a tour that is not ACTIVE. */
function rideDayMessage(tour: GuardedTour): string {
  if (isReadOnly(tour)) return readOnlyMessage(tour);
  return `This tour is ${tour.status.toLowerCase()}. Check-ins and ride-day actions are available once the tour is active.`;
}

/** Message explaining why the tour is read-only, or null when it can be changed. */
export function readOnlyTourMessage(tourId: string | null | undefined): string | null {
  if (!guardedTour || tourId !== guardedTour.tourId || !isReadOnly(guardedTour)) return null;
  return readOnlyMessage(guardedTour);
}

/** Message explaining why ride-day actions are blocked, or null when allowed. */
export function rideDayBlockedMessage(tourId: string | null | undefined): string | null {
  if (!guardedTour || tourId !== guardedTour.tourId) return null;
  return rideDayMessage(guardedTour);
}

/** Tour-administration paths under /v1/tours/{tourId} that stay allowed. */
const ADMIN_SUFFIXES = ['/provision', '/archive'];

/** Ride-day paths under /v1/tours/{tourId}: allowed on an ACTIVE tour only. */
const RIDE_DAY_PATHS: readonly RegExp[] = [
  /^\/checkins$/,
  /^\/rides\/(open|start)$/,
  /^\/rides\/[^/]+\/(close|checkins|self-checkins)(\/|$)/,
  /^\/rides\/[^/]+\/stages\/[^/]+\/pitstop\//,
  /^\/riders\/[^/]+\/(exit|baggage)(\/|$)/,
];

/** Create or update a ride (also matches /rides/open, so test ride-day first). */
const RIDE_DEFINITION_PATH = /^\/rides(\/[^/]+)?$/;

/** Paths outside /v1/tours/{tourId} whose body names the tour. */
const TOUR_BODY_PATHS = ['/v1/notifications', '/v1/notifications/reminders'];

function stripQuery(path: string): string {
  const index = path.indexOf('?');
  return index === -1 ? path : path.slice(0, index);
}

/**
 * Message when this request is not allowed on the guarded tour, otherwise null.
 */
export function blockedWriteMessage(method: string, path: string, body?: unknown): string | null {
  if (!guardedTour || method.toUpperCase() === 'GET') return null;
  const cleanPath = stripQuery(path);

  const prefixes = [guardedTour.tourId, encodeURIComponent(guardedTour.tourId)].map((id) => `/v1/tours/${id}`);
  for (const prefix of prefixes) {
    if (cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) {
      const rest = cleanPath.slice(prefix.length);
      if (ADMIN_SUFFIXES.includes(rest)) return null;
      if (RIDE_DAY_PATHS.some((pattern) => pattern.test(rest))) return rideDayMessage(guardedTour);
      if (RIDE_DEFINITION_PATH.test(rest)
        && allowsRideDefinitions(guardedTour as Pick<Tour, 'status' | 'provisionedAt'>)) return null;
      return isReadOnly(guardedTour) ? readOnlyMessage(guardedTour) : null;
    }
  }

  if (TOUR_BODY_PATHS.includes(cleanPath) && body && typeof body === 'object') {
    const { tourId, reminderType } = body as Record<string, unknown>;
    if (tourId !== guardedTour.tourId) return null;
    if (isReadOnly(guardedTour)) return readOnlyMessage(guardedTour);
    if (reminderType === 'APPLICANT_ACTIVITY'
      && !allowsApplicantWrites(guardedTour as Pick<Tour, 'status' | 'provisionedAt'>)) {
      return 'Applicant reminders can be sent only while the tour is open.';
    }
  }
  return null;
}
