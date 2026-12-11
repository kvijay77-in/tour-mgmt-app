/**
 * Applicant status labels, colours and allowed transitions (mirrors the
 * backend). See docs/requirements/applicants-registration.md.
 */

import { COLORS } from '../constants/colors';
import { ApplicantStatus, EventActivity } from '../types/models';

/** Display order of the statuses. */
export const APPLICANT_STATUSES: readonly ApplicantStatus[] = [
  ApplicantStatus.PRE_REGISTERED,
  ApplicantStatus.CONFIRMED,
  ApplicantStatus.WAIT_LISTED,
  ApplicantStatus.NOT_ACCEPTED,
  ApplicantStatus.TOUR_FEE_PAID,
  ApplicantStatus.REGISTERED,
  ApplicantStatus.WITHDRAWN,
];

export const APPLICANT_STATUS_LABELS: Record<ApplicantStatus, string> = {
  [ApplicantStatus.PRE_REGISTERED]: 'Pre-registered',
  [ApplicantStatus.CONFIRMED]: 'Confirmed',
  [ApplicantStatus.WAIT_LISTED]: 'Wait-listed',
  [ApplicantStatus.NOT_ACCEPTED]: 'Not accepted',
  [ApplicantStatus.TOUR_FEE_PAID]: 'Tour fee paid',
  [ApplicantStatus.REGISTERED]: 'Registered',
  [ApplicantStatus.WITHDRAWN]: 'Withdrawn',
};

export const APPLICANT_STATUS_COLORS: Record<ApplicantStatus, string> = {
  [ApplicantStatus.PRE_REGISTERED]: COLORS.gray[600],
  [ApplicantStatus.CONFIRMED]: COLORS.primary,
  [ApplicantStatus.WAIT_LISTED]: '#B45309',
  [ApplicantStatus.NOT_ACCEPTED]: COLORS.danger,
  [ApplicantStatus.TOUR_FEE_PAID]: COLORS.secondary,
  [ApplicantStatus.REGISTERED]: '#15803D',
  [ApplicantStatus.WITHDRAWN]: COLORS.gray[400],
};

const TRANSITIONS: Record<ApplicantStatus, readonly ApplicantStatus[]> = {
  [ApplicantStatus.PRE_REGISTERED]: [
    ApplicantStatus.CONFIRMED,
    ApplicantStatus.WAIT_LISTED,
    ApplicantStatus.NOT_ACCEPTED,
    ApplicantStatus.WITHDRAWN,
  ],
  [ApplicantStatus.WAIT_LISTED]: [
    ApplicantStatus.CONFIRMED,
    ApplicantStatus.NOT_ACCEPTED,
    ApplicantStatus.WITHDRAWN,
  ],
  [ApplicantStatus.NOT_ACCEPTED]: [ApplicantStatus.CONFIRMED, ApplicantStatus.WITHDRAWN],
  [ApplicantStatus.CONFIRMED]: [ApplicantStatus.TOUR_FEE_PAID, ApplicantStatus.WITHDRAWN],
  [ApplicantStatus.TOUR_FEE_PAID]: [ApplicantStatus.REGISTERED, ApplicantStatus.WITHDRAWN],
  [ApplicantStatus.REGISTERED]: [],
  [ApplicantStatus.WITHDRAWN]: [],
};

/** Statuses that may record an activity without its own eligibleStatuses. */
export const DEFAULT_ELIGIBLE_STATUSES: readonly ApplicantStatus[] = APPLICANT_STATUSES.filter(
  (status) => status !== ApplicantStatus.REGISTERED && status !== ApplicantStatus.WITHDRAWN,
);

export function canTransition(from: ApplicantStatus, to: ApplicantStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function eligibleStatusesFor(
  activity: Pick<EventActivity, 'eligibleStatuses'>,
): readonly ApplicantStatus[] {
  return activity.eligibleStatuses?.length ? activity.eligibleStatuses : DEFAULT_ELIGIBLE_STATUSES;
}

export function applicantStatusLabel(status: ApplicantStatus | string | null | undefined): string {
  if (!status) return '';
  return APPLICANT_STATUS_LABELS[status as ApplicantStatus] ?? status;
}
