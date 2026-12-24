/**
 * Occurrence rules by event type. A SINGLE event has one occurrence that is not
 * cancelled, covering the event dates; the backend enforces the same rule.
 */

import { EventDefinition, EventOccurrence, EventType, OccurrenceStatus } from '../types/models';

export function canAddOccurrence(
  event: Pick<EventDefinition, 'eventType'>,
  occurrences: Array<Pick<EventOccurrence, 'status'>>,
): boolean {
  return event.eventType !== EventType.SINGLE
    || occurrences.every((occurrence) => occurrence.status === OccurrenceStatus.CANCELLED);
}

/** A replacement for a cancelled occurrence needs a new sequence, as the old one keeps its ID. */
export function nextOccurrenceSeq(occurrences: Array<Pick<EventOccurrence, 'seq'>>): number {
  return occurrences.reduce((highest, occurrence) => Math.max(highest, occurrence.seq), 0) + 1;
}
