/**
 * Tour status changes offered on Define/Update Tour. The backend does not
 * enforce transitions, so the app offers only the sensible ones:
 * PLANNING → OPEN → ACTIVE → COMPLETED, OPEN → PLANNING, and cancellation
 * before completion. A cancelled tour cannot be reinstated here.
 */

import { Tour, TourStatus } from '../types/models';

export interface TourStatusAction {
  status: TourStatus;
  label: string;
  /** Shown in the confirmation dialog */
  message: string;
}

const OPEN: TourStatusAction = {
  status: TourStatus.OPEN,
  label: 'Open registration',
  message: 'The tour becomes visible to everyone allowed to see it and applications can be accepted.',
};
const BACK_TO_PLANNING: TourStatusAction = {
  status: TourStatus.PLANNING,
  label: 'Back to Planning',
  message: 'Applications stop and only Administrators will see the tour.',
};
const ACTIVATE: TourStatusAction = {
  status: TourStatus.ACTIVE,
  label: 'Make Active',
  message: 'Check-ins and ride-day actions become available. Applications are no longer accepted.',
};
const COMPLETE: TourStatusAction = {
  status: TourStatus.COMPLETED,
  label: 'Mark Completed',
  message: 'The tour becomes read-only. It cannot be made active again here.',
};
const CANCEL: TourStatusAction = {
  status: TourStatus.CANCELLED,
  label: 'Cancel tour',
  message: 'Registration closes, new rides and rider self check-ins are rejected and only Administrators will see the tour. This cannot be undone here.',
};

export function tourStatusActions(tour: Pick<Tour, 'status' | 'provisionedAt'>): TourStatusAction[] {
  switch (tour.status) {
    case TourStatus.PLANNING:
      // Registration needs the tour tables.
      return tour.provisionedAt ? [OPEN, CANCEL] : [CANCEL];
    case TourStatus.OPEN:
      return [ACTIVATE, BACK_TO_PLANNING, CANCEL];
    case TourStatus.ACTIVE:
      return [COMPLETE, CANCEL];
    default:
      return [];
  }
}
