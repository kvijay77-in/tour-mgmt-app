import { describe, expect, it } from '@jest/globals';
import { EventType } from '../../types/models';
import { canAddOccurrence, dateSeqOf, parseOccurrenceId } from '../eventOccurrences';

const single = { eventType: EventType.SINGLE };

describe('canAddOccurrence', () => {
  it('allows the first occurrence of a single event', () => {
    expect(canAddOccurrence(single, [])).toBe(true);
  });

  it('never allows a second one, even after the first is cancelled', () => {
    expect(canAddOccurrence(single, [{ occurrenceId: 'EVT-REG#SINGLE#1' }])).toBe(false);
  });

  it('never limits a repeating event', () => {
    expect(canAddOccurrence({ eventType: EventType.REPEATING }, [{ occurrenceId: 'EVT-REG#2026-01-10#1' }])).toBe(true);
  });
});

describe('occurrence IDs', () => {
  it.each([
    ['EVT-REG#2026-01-10#2', '2026-01-10#2', '2026-01-10', 2],
    ['EVT-REG#SINGLE#1', 'SINGLE#1', '', 1],
  ])('reads %s', (occurrenceId, dateSeq, date, seq) => {
    expect(dateSeqOf(occurrenceId)).toBe(dateSeq);
    expect(parseOccurrenceId(occurrenceId)).toEqual({ eventId: 'EVT-REG', date, seq });
  });
});
