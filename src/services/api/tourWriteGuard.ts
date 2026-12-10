/**
 * Read-only tour guard — no writes while the tour context is not ACTIVE
 * (a tour manager viewing a PLANNING or COMPLETED tour). Applicant
 * registration runs on a provisioned PLANNING tour, so event writes (and
 * applicant activity reminders) are allowed there.
 *
 * TourContext sets the read-only tour; apiClient refuses matching writes
 * before they leave the device, and local capture (check-ins, event scans)
 * calls assertTourWritable() before queuing anything.
 *
 * Tour administration stays allowed: create/update tour (/v1/tours),
 * provision and archive.
 *
 * No imports from apiClient (it imports this module).
 */

export const TOUR_READ_ONLY_ERROR_CODE = 'TOUR_READ_ONLY';

interface ReadOnlyTour {
  tourId: string;
  status: string;
  provisionedAt?: string;
}

let readOnlyTour: ReadOnlyTour | null = null;

/** Set by TourContext: the selected tour when it is read-only, otherwise null. */
export function setReadOnlyTour(tour: ReadOnlyTour | null): void {
  readOnlyTour = tour
    ? { tourId: tour.tourId, status: tour.status, provisionedAt: tour.provisionedAt }
    : null;
}

export function getReadOnlyTourId(): string | null {
  return readOnlyTour?.tourId ?? null;
}

function message(tour: ReadOnlyTour): string {
  return `This tour is ${tour.status.toLowerCase()} and read-only. Changes are allowed only for active tours.`;
}

/** Message explaining why writes to this tour are blocked, or null when allowed. */
export function readOnlyTourMessage(tourId: string | null | undefined): string | null {
  if (!readOnlyTour || !tourId || tourId !== readOnlyTour.tourId) return null;
  return message(readOnlyTour);
}

/** Tour-administration paths under /v1/tours/{tourId} that stay allowed. */
const ADMIN_SUFFIXES = ['/provision', '/archive'];

/** Paths outside /v1/tours/{tourId} whose body names the tour. */
const TOUR_BODY_PATHS = ['/v1/notifications', '/v1/notifications/reminders'];

function allowsRegistrationWrites(tour: ReadOnlyTour): boolean {
  return tour.status === 'PLANNING' && Boolean(tour.provisionedAt);
}

function stripQuery(path: string): string {
  const index = path.indexOf('?');
  return index === -1 ? path : path.slice(0, index);
}

/**
 * Message when this request would write to the read-only tour, otherwise null.
 */
export function blockedWriteMessage(method: string, path: string, body?: unknown): string | null {
  if (!readOnlyTour || method.toUpperCase() === 'GET') return null;
  const cleanPath = stripQuery(path);

  const prefixes = [readOnlyTour.tourId, encodeURIComponent(readOnlyTour.tourId)].map((id) => `/v1/tours/${id}`);
  for (const prefix of prefixes) {
    if (cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) {
      const rest = cleanPath.slice(prefix.length);
      const eventPath = rest === '/events' || rest.startsWith('/events/');
      if (eventPath && allowsRegistrationWrites(readOnlyTour)) return null;
      return ADMIN_SUFFIXES.includes(rest) ? null : message(readOnlyTour);
    }
  }

  if (TOUR_BODY_PATHS.includes(cleanPath) && body && typeof body === 'object') {
    const { tourId, reminderType } = body as Record<string, unknown>;
    if (reminderType === 'APPLICANT_ACTIVITY' && allowsRegistrationWrites(readOnlyTour)) return null;
    if (tourId === readOnlyTour.tourId) return message(readOnlyTour);
  }
  return null;
}
