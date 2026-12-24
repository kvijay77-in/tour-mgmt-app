/** Creates the one occurrence of a new SINGLE event. */

import { createOccurrence } from '../api/eventsApi';
import { logger } from '../../utils/logger';

const TAG = 'SingleOccurrence';

/** A retried request can find the occurrence its first attempt created. */
const ALREADY_CREATED_CODES = new Set(['OCCURRENCE_ALREADY_EXISTS', 'SINGLE_OCCURRENCE_EXISTS']);

/**
 * Create the occurrence covering the event dates. Returns false instead of
 * throwing: the event is already saved, and the occurrence can be added later.
 */
export async function createSingleOccurrence(
  tourId: string,
  eventId: string,
  startDate: string,
  endDate: string,
): Promise<boolean> {
  try {
    const outcome = await createOccurrence(tourId, eventId, { startDate, endDate, seq: 1 });
    if (outcome.kind === 'success' || ALREADY_CREATED_CODES.has(outcome.error.code)) return true;
    logger.warn(TAG, 'Occurrence not created', { eventId, code: outcome.error.code });
  } catch (err) {
    logger.error(TAG, 'Creating the occurrence failed', err);
  }
  return false;
}
