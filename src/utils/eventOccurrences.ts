/**
 * Occurrence rules by event type. A SINGLE event has one occurrence, covering the
 * event dates. Cancelling it is final: the app never offers a replacement.
 */

import { EventDefinition, EventOccurrence, EventType } from '../types/models';
import { isValidDateString } from './eventActivity';

export function canAddOccurrence(
  event: Pick<EventDefinition, 'eventType'>,
  occurrences: Array<Pick<EventOccurrence, 'occurrenceId'>>,
): boolean {
  return event.eventType !== EventType.SINGLE || occurrences.length === 0;
}

/**
 * The part of an occurrence ID after the event ID: `2026-01-10#1`, or `SINGLE#1`
 * for a SINGLE event.
 */
export function dateSeqOf(occurrenceId: string): string {
  return occurrenceId.slice(occurrenceId.indexOf('#') + 1);
}

/** Fallback when the occurrence is not loaded. `date` is empty when the ID has none. */
export function parseOccurrenceId(occurrenceId: string): { eventId: string; date: string; seq: number } {
  const [eventId = '', date = '', seq = '0'] = occurrenceId.split('#');
  return { eventId, date: isValidDateString(date) ? date : '', seq: Number.parseInt(seq, 10) || 0 };
}
