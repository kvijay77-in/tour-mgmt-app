/**
 * Quick Start / Complete / Cancel controls on Events Home.
 * See docs/design/events.md.
 */

import { EventOccurrence, OccurrenceStatus } from '../types/models';
import { isWithinWindow, occurrenceWindow } from './eventWindows';

export type QuickAction = 'start' | 'complete' | 'cancel';

export interface QuickActionPermissions {
  /** MANAGE_EVENT_OCCURRENCES */
  canManageOccurrences: boolean;
  /** False on read-only tours */
  canWriteEvents: boolean;
}

export interface QuickActions {
  actions: QuickAction[];
  /** Shown but not usable: offline, or the tour is read-only */
  disabled: boolean;
}

/** @param today UTC date, because the backend start guard uses it */
export function getQuickActions(
  occurrence: Pick<EventOccurrence, 'status' | 'date' | 'startDate' | 'endDate'>,
  today: string,
  permissions: QuickActionPermissions,
  online: boolean,
): QuickActions {
  const disabled = !online || !permissions.canWriteEvents;
  if (!permissions.canManageOccurrences) return { actions: [], disabled };
  if (occurrence.status === OccurrenceStatus.ACTIVE) return { actions: ['complete', 'cancel'], disabled };
  if (occurrence.status === OccurrenceStatus.PLANNED && isWithinWindow(today, occurrenceWindow(occurrence))) {
    return { actions: ['start'], disabled };
  }
  return { actions: [], disabled };
}
