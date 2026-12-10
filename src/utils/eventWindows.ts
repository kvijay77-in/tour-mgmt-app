/**
 * Date windows of events, occurrences and activities (all YYYY-MM-DD,
 * inclusive). An activity window is the occurrence override, else the activity
 * definition, else the occurrence window — then clipped to the occurrence.
 * Mirrors the backend. See docs/design/events.md.
 */

import type { ActivityOverride, EventActivity, EventOccurrence } from '../types/models';
import { isValidDateString } from './eventActivity';

export interface DateWindow {
  opensOn: string;
  closesOn: string;
}

/**
 * The backend compares start dates and record timestamps with the UTC date, so
 * "is it open now" checks use the same day.
 */
export function getUtcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Occurrences created before windows existed only have `date`. */
export function occurrenceWindow(
  occurrence: Pick<EventOccurrence, 'date' | 'startDate' | 'endDate'>,
): DateWindow {
  const opensOn = occurrence.startDate ?? occurrence.date;
  return { opensOn, closesOn: occurrence.endDate ?? opensOn };
}

export function activityWindow(
  occurrence: Pick<EventOccurrence, 'date' | 'startDate' | 'endDate'>,
  activity: Pick<EventActivity, 'opensOn' | 'closesOn'>,
  override?: Pick<ActivityOverride, 'opensOn' | 'closesOn'> | null,
): DateWindow {
  const outer = occurrenceWindow(occurrence);
  const opens = override?.opensOn || activity.opensOn || outer.opensOn;
  const closes = override?.closesOn || activity.closesOn || outer.closesOn;
  return {
    opensOn: opens > outer.opensOn ? opens : outer.opensOn,
    closesOn: closes < outer.closesOn ? closes : outer.closesOn,
  };
}

export function isWithinWindow(day: string, window: DateWindow): boolean {
  return day >= window.opensOn && day <= window.closesOn;
}

export function formatWindow(window: DateWindow): string {
  return window.opensOn === window.closesOn ? window.opensOn : `${window.opensOn} to ${window.closesOn}`;
}

export const DATE_WINDOW_MESSAGES = {
  FORMAT: 'Enter dates as YYYY-MM-DD.',
  REQUIRED: 'Start and end dates are required.',
  ORDER: 'The end date must be on or after the start date.',
} as const;

interface ValidateOptions {
  /** Both dates must be given */
  required?: boolean;
  /** Both dates must lie inside these (either side may be unknown) */
  within?: Partial<DateWindow> | null;
  /** Name of the enclosing range, used in the message */
  withinLabel?: string;
}

/** Message for an invalid date range, or null. Blank values mean "not set". */
export function validateDateRange(
  from: string | null | undefined,
  to: string | null | undefined,
  options: ValidateOptions = {},
): string | null {
  const start = from?.trim() ?? '';
  const end = to?.trim() ?? '';
  if (options.required && (!start || !end)) return DATE_WINDOW_MESSAGES.REQUIRED;
  if ((start && !isValidDateString(start)) || (end && !isValidDateString(end))) {
    return DATE_WINDOW_MESSAGES.FORMAT;
  }
  if (start && end && end < start) return DATE_WINDOW_MESSAGES.ORDER;

  const { opensOn, closesOn } = options.within ?? {};
  const outside = [start, end].some(
    (day) => day && ((opensOn && day < opensOn) || (closesOn && day > closesOn)),
  );
  if (outside) {
    return `Dates must be inside the ${options.withinLabel ?? 'allowed'} dates `
      + `(${opensOn ?? '…'} to ${closesOn ?? '…'}).`;
  }
  return null;
}

/** "2026-02-12 #1", or "2026-02-12 to 2026-02-14 #1" for a multi-day occurrence. */
export function formatOccurrenceLabel(
  occurrence: Pick<EventOccurrence, 'date' | 'startDate' | 'endDate' | 'seq'>,
): string {
  return `${formatWindow(occurrenceWindow(occurrence))} #${occurrence.seq}`;
}
