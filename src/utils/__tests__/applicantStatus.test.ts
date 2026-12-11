import { describe, expect, it } from '@jest/globals';
import { ApplicantStatus } from '../../types/models';
import {
  APPLICANT_STATUSES,
  applicantStatusLabel,
  canTransition,
  eligibleStatusesFor,
} from '../applicantStatus';

describe('applicantStatus', () => {
  it('labels every status', () => {
    for (const status of APPLICANT_STATUSES) {
      expect(applicantStatusLabel(status)).not.toBe(status);
    }
    expect(applicantStatusLabel(ApplicantStatus.TOUR_FEE_PAID)).toBe('Tour fee paid');
  });

  it('allows only the backend transitions', () => {
    expect(canTransition(ApplicantStatus.PRE_REGISTERED, ApplicantStatus.CONFIRMED)).toBe(true);
    expect(canTransition(ApplicantStatus.CONFIRMED, ApplicantStatus.REGISTERED)).toBe(false);
    expect(canTransition(ApplicantStatus.WITHDRAWN, ApplicantStatus.CONFIRMED)).toBe(false);
  });

  it('excludes finished applicants from the default eligibility', () => {
    const defaults = eligibleStatusesFor({});
    expect(defaults).not.toContain(ApplicantStatus.REGISTERED);
    expect(defaults).not.toContain(ApplicantStatus.WITHDRAWN);
    expect(eligibleStatusesFor({ eligibleStatuses: [ApplicantStatus.CONFIRMED] }))
      .toEqual([ApplicantStatus.CONFIRMED]);
  });
});
