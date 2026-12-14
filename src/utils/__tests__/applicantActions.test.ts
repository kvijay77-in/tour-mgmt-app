import { describe, expect, it } from '@jest/globals';
import {
  Applicant,
  ApplicantStatus,
  EventActivity,
  EventDefinition,
  EventOccurrence,
  EventType,
  OccurrenceStatus,
} from '../../types/models';
import {
  buildApplicantActions,
  describeInputs,
  filterApplicants,
  pickActiveOccurrence,
  reminderActivities,
  targetsFor,
} from '../applicantActions';

function activity(patch: Partial<EventActivity> & { activityId: string; sequenceNo: number }): EventActivity {
  return {
    name: patch.activityId,
    enabled: true,
    mandatory: false,
    allowedTypeCodes: [],
    allowOptOut: false,
    prerequisiteActivityIds: [],
    restrictToAssignedUsers: false,
    variantOptions: [],
    notes: '',
    ...patch,
  };
}

const EVENT: EventDefinition = {
  eventId: 'EVT-REG',
  eventName: 'Registration',
  eventType: EventType.SINGLE,
  location: '',
  sequenceEnforced: false,
  defaultAllowedTypeCodes: [],
  participantScope: 'APPLICANT',
  activities: [
    activity({
      activityId: 'ACT-001',
      sequenceNo: 1,
      effect: 'SET_STATUS',
      eligibleStatuses: [ApplicantStatus.PRE_REGISTERED, ApplicantStatus.WAIT_LISTED],
      decisionOptions: [
        { value: 'ACCEPT', label: 'Accept', targetStatus: ApplicantStatus.CONFIRMED },
        { value: 'WAITLIST', label: 'Wait-list', targetStatus: ApplicantStatus.WAIT_LISTED },
      ],
    }),
    activity({ activityId: 'ACT-002', sequenceNo: 2, effect: 'ALLOCATE_RIDER_ID', closesOn: '2026-02-05' }),
    activity({
      activityId: 'ACT-003',
      sequenceNo: 3,
      effect: 'CAPTURE_INPUT',
      inputFields: [
        { key: 'addons', label: 'Add-ons', type: 'MULTI_SELECT', required: false, options: [{ value: 'S', label: 'Shirt' }] },
        { key: 'roommate', label: 'Roommate', type: 'PARTICIPANT_REF', required: false },
      ],
    }),
  ],
};

const OCCURRENCE: EventOccurrence = {
  eventId: 'EVT-REG',
  occurrenceId: 'EVT-REG#2026-02-01#1',
  dateSeq: '2026-02-01#1',
  date: '2026-02-01',
  startDate: '2026-02-01',
  endDate: '2026-02-10',
  seq: 1,
  status: OccurrenceStatus.ACTIVE,
  activityOverrides: [],
};

function applicant(preRegistrationId: string, status: ApplicantStatus, patch: Partial<Applicant> = {}): Applicant {
  return { preRegistrationId, profileId: preRegistrationId, status, appliedAt: '2026-02-01', ...patch };
}

const build = (today: string, canManage = true, occurrence = OCCURRENCE) =>
  buildApplicantActions([{ event: EVENT, occurrence }], today, canManage);

describe('buildApplicantActions', () => {
  it('offers each decision option and open staff effects', () => {
    expect(build('2026-02-03').map((action) => action.label)).toEqual(['Accept', 'Wait-list', 'ACT-002']);
  });

  it('drops actions whose window has closed or whose activity is off', () => {
    expect(build('2026-02-06').map((action) => action.kind)).toEqual(['decision', 'decision']);
    const off = { ...OCCURRENCE, activityOverrides: [{ activityId: 'ACT-001', enabled: false }] };
    expect(build('2026-02-03', true, off).map((action) => action.kind)).toEqual(['allocate']);
  });

  it('does not offer a payment activity as a plain record', () => {
    const payment = { enabled: true, amountPaise: 100_000, description: 'Fee' };
    const event = {
      ...EVENT,
      activities: EVENT.activities.map((item) => (item.activityId === 'ACT-002' ? { ...item, payment } : item)),
    };
    const actions = buildApplicantActions([{ event, occurrence: OCCURRENCE }], '2026-02-03', true);

    expect(actions.map((action) => action.label)).toEqual(['Accept', 'Wait-list']);
  });

  it('offers nothing without permission or an active occurrence', () => {
    expect(build('2026-02-03', false)).toEqual([]);
    expect(build('2026-02-03', true, { ...OCCURRENCE, status: OccurrenceStatus.PLANNED })).toEqual([]);
  });
});

describe('targetsFor', () => {
  const applicants = [
    applicant('P10', ApplicantStatus.TOUR_FEE_PAID),
    applicant('P2', ApplicantStatus.TOUR_FEE_PAID),
    applicant('P3', ApplicantStatus.PRE_REGISTERED),
    applicant('P4', ApplicantStatus.WAIT_LISTED),
  ];
  const [accept, waitlist, allocate] = build('2026-02-03');

  it('orders by pre-registration number', () => {
    expect(targetsFor(allocate, applicants).map((item) => item.preRegistrationId)).toEqual(['P2', 'P10']);
  });

  it('respects eligible statuses and allowed transitions', () => {
    expect(targetsFor(accept, applicants).map((item) => item.preRegistrationId)).toEqual(['P3', 'P4']);
    // Already wait-listed, so wait-listing again is not a transition.
    expect(targetsFor(waitlist, applicants).map((item) => item.preRegistrationId)).toEqual(['P3']);
  });
});

describe('reminderActivities', () => {
  it('leaves out pre-registration and activities switched off for the occurrence', () => {
    const apply = activity({ activityId: 'ACT-000', sequenceNo: 0, effect: 'CREATE_PARTICIPANT' });
    const event = { ...EVENT, activities: [...EVENT.activities, apply] };
    const occurrence = { ...OCCURRENCE, activityOverrides: [{ activityId: 'ACT-002', enabled: false }] };

    expect(reminderActivities(event, occurrence).map((item) => item.activityId)).toEqual(['ACT-001', 'ACT-003']);
  });
});

describe('pickActiveOccurrence', () => {
  it('prefers the active occurrence covering today', () => {
    const old = { ...OCCURRENCE, occurrenceId: 'OLD', startDate: '2026-01-01', endDate: '2026-01-02', date: '2026-01-01' };
    expect(pickActiveOccurrence([old, OCCURRENCE], '2026-02-03')).toBe(OCCURRENCE);
    expect(pickActiveOccurrence([old], '2026-02-03')).toBe(old);
    expect(pickActiveOccurrence([{ ...OCCURRENCE, status: OccurrenceStatus.PLANNED }], '2026-02-03')).toBeNull();
  });
});

describe('filterApplicants', () => {
  const applicants = [
    applicant('P1', ApplicantStatus.CONFIRMED, { name: 'Asha Rao' }),
    applicant('P2', ApplicantStatus.REGISTERED, { name: 'Ben', riderId: 'R007' }),
  ];

  it('filters by status and searches name, P-ID and Rider ID', () => {
    expect(filterApplicants(applicants, ApplicantStatus.CONFIRMED, '')).toHaveLength(1);
    expect(filterApplicants(applicants, null, 'asha')[0].preRegistrationId).toBe('P1');
    expect(filterApplicants(applicants, null, 'r007')[0].preRegistrationId).toBe('P2');
    expect(filterApplicants(applicants, ApplicantStatus.CONFIRMED, 'ben')).toEqual([]);
  });
});

describe('describeInputs', () => {
  it('shows option labels and leaves out applicant references', () => {
    const lines = describeInputs({
      activityInputs: { 'ACT-003': { inputs: { addons: ['S'], roommate: 'P2' } } },
    }, [EVENT]);
    expect(lines).toEqual([{ key: 'EVT-REG|ACT-003|addons', label: 'Add-ons', value: 'Shirt' }]);
  });
});
