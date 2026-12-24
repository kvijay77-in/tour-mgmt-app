import { describe, expect, it } from '@jest/globals';
import { EventType, OccurrenceStatus } from '../../types/models';
import { canAddOccurrence, nextOccurrenceSeq } from '../eventOccurrences';

const single = { eventType: EventType.SINGLE };

describe('canAddOccurrence', () => {
  it('allows the first occurrence of a single event', () => {
    expect(canAddOccurrence(single, [])).toBe(true);
  });

  it.each([OccurrenceStatus.PLANNED, OccurrenceStatus.ACTIVE, OccurrenceStatus.COMPLETED])(
    'blocks a second occurrence of a single event when one is %s',
    (status) => {
      expect(canAddOccurrence(single, [{ status }])).toBe(false);
    },
  );

  it('allows a replacement when the only occurrences are cancelled', () => {
    expect(canAddOccurrence(single, [{ status: OccurrenceStatus.CANCELLED }])).toBe(true);
  });

  it('never limits a repeating event', () => {
    expect(canAddOccurrence({ eventType: EventType.REPEATING }, [{ status: OccurrenceStatus.ACTIVE }])).toBe(true);
  });
});

describe('nextOccurrenceSeq', () => {
  it('starts at 1 and goes past the highest sequence', () => {
    expect(nextOccurrenceSeq([])).toBe(1);
    expect(nextOccurrenceSeq([{ seq: 3 }, { seq: 1 }])).toBe(4);
  });
});
