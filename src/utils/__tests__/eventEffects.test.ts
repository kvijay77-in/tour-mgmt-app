import { describe, expect, it } from '@jest/globals';
import {
  allowedSuccessStatuses,
  canHavePayment,
  describePaymentAmountLimit,
  effectAllowsOptOut,
  effectsForScope,
  isApplicantEvent,
  isStaffOnlyEffect,
  scopeOf,
  toActivityExtensions,
  toPaymentAmountText,
  validateActivityExtensions,
  withPaymentAmount,
} from '../eventEffects';
import { ApplicantStatus, EventActivity } from '../../types/models';

const activity = (activityId: string, patch: Partial<EventActivity> = {}): EventActivity => ({
  activityId,
  name: activityId,
  sequenceNo: 1,
  enabled: true,
  mandatory: false,
  allowedTypeCodes: [],
  allowOptOut: false,
  prerequisiteActivityIds: [],
  restrictToAssignedUsers: false,
  variantOptions: [],
  notes: '',
  ...patch,
});

const DATES = { startDate: '2026-12-01', endDate: '2027-01-31' };

describe('eventEffects', () => {
  it('defaults the scope to tour riders', () => {
    expect(scopeOf({})).toBe('TOUR_RIDER');
    expect(isApplicantEvent({ participantScope: 'APPLICANT' })).toBe(true);
  });

  it('offers participant-changing effects only to applicant events', () => {
    expect(effectsForScope('TOUR_RIDER')).toEqual(['NONE', 'CAPTURE_INPUT']);
    expect(effectsForScope('APPLICANT')).toHaveLength(6);
  });

  it('knows the staff-only and opt-out effects', () => {
    expect(isStaffOnlyEffect('SET_STATUS')).toBe(true);
    expect(isStaffOnlyEffect('WITHDRAW_PARTICIPANT')).toBe(false);
    expect(effectAllowsOptOut(undefined)).toBe(true);
    expect(effectAllowsOptOut('ALLOCATE_RIDER_ID')).toBe(false);
  });
});

describe('toActivityExtensions', () => {
  it('drops applicant-only settings on tour-rider events', () => {
    expect(toActivityExtensions(activity('ACT-001', {
      effect: 'SET_STATUS',
      decisionOptions: [{ value: 'OK', label: 'OK', targetStatus: ApplicantStatus.CONFIRMED }],
      eligibleStatuses: [ApplicantStatus.CONFIRMED],
      notifyOnRecordRuleId: 'RULE',
      opensOn: ' 2026-12-02 ',
    }), 'TOUR_RIDER')).toEqual({ opensOn: '2026-12-02' });
  });

  it('sends only the attributes of each input type', () => {
    const result = toActivityExtensions(activity('ACT-001', {
      effect: 'CAPTURE_INPUT',
      inputFields: [{ key: 'size ', label: 'Size', type: 'BOOLEAN', required: true, options: [], maxLength: 5 }],
    }), 'APPLICANT');
    expect(result.inputFields).toEqual([{ key: 'size', label: 'Size', type: 'BOOLEAN', required: true }]);
  });
});

describe('validateActivityExtensions', () => {
  it('accepts a valid applicant flow', () => {
    expect(validateActivityExtensions([
      activity('ACT-001', { effect: 'CREATE_PARTICIPANT' }),
      activity('ACT-002', {
        effect: 'SET_STATUS',
        decisionOptions: [{ value: 'CONFIRM', label: 'Confirm', targetStatus: ApplicantStatus.CONFIRMED }],
        opensOn: '2026-12-05',
      }),
    ], 'APPLICANT', DATES)).toEqual({});
  });

  it('requires a single first pre-registration activity', () => {
    const errors = validateActivityExtensions([
      activity('ACT-001'),
      activity('ACT-002', { effect: 'CREATE_PARTICIPANT' }),
    ], 'APPLICANT', DATES);
    expect(errors['ACT-002.effect']).toMatch(/must be first/);
  });

  it('reports missing options, missing inputs and windows outside the event', () => {
    const errors = validateActivityExtensions([
      activity('ACT-001', { effect: 'SET_STATUS', closesOn: '2027-02-01' }),
      activity('ACT-002', { effect: 'CAPTURE_INPUT' }),
      activity('ACT-003', {
        inputFields: [{ key: 'mate', label: 'Room-mate', type: 'PARTICIPANT_REF', required: false }],
      }),
    ], 'APPLICANT', DATES);
    expect(Object.keys(errors).sort()).toEqual([
      'ACT-001.decisionOptions', 'ACT-001.window', 'ACT-002.inputFields', 'ACT-003.inputFields',
    ]);
  });
});

describe('payment allowed', () => {
  it.each(['NONE', 'CAPTURE_INPUT', undefined] as const)('allows effect %s', (effect) => {
    expect(canHavePayment(activity('ACT-001', { effect }))).toBe(true);
  });

  it.each(['CREATE_PARTICIPANT', 'SET_STATUS', 'WITHDRAW_PARTICIPANT', 'ALLOCATE_RIDER_ID'] as const)(
    'refuses effect %s',
    (effect) => {
      expect(canHavePayment(activity('ACT-001', { effect }))).toBe(false);
    },
  );

  it('refuses required inputs and variant options, not optional inputs', () => {
    const field = { key: 'note', label: 'Note', type: 'TEXT' as const };
    expect(canHavePayment(activity('ACT-001', { inputFields: [{ ...field, required: true }] }))).toBe(false);
    expect(canHavePayment(activity('ACT-001', { variantOptions: ['S', 'M'] }))).toBe(false);
    expect(canHavePayment(activity('ACT-001', { inputFields: [{ ...field, required: false }] }))).toBe(true);
  });
});

describe('allowedSuccessStatuses', () => {
  const allowed = (eligibleStatuses?: ApplicantStatus[]) => allowedSuccessStatuses({ eligibleStatuses });

  it('offers none from the default statuses', () => {
    expect(allowed()).toEqual([]);
  });

  it('offers what every eligible status can move to', () => {
    expect(allowed([ApplicantStatus.CONFIRMED])).toEqual([ApplicantStatus.TOUR_FEE_PAID]);
    expect(allowed([ApplicantStatus.PRE_REGISTERED, ApplicantStatus.WAIT_LISTED]))
      .toEqual([ApplicantStatus.CONFIRMED, ApplicantStatus.NOT_ACCEPTED]);
  });

  it('never offers Registered or Withdrawn', () => {
    expect(allowed([ApplicantStatus.TOUR_FEE_PAID])).toEqual([]);
  });
});

describe('payment payload', () => {
  const stored = {
    enabled: true,
    amountPaise: 2500000,
    description: 'Tour fee',
    onSuccessStatus: ApplicantStatus.TOUR_FEE_PAID,
  };
  const paid = activity('ACT-001', { payment: stored, eligibleStatuses: [ApplicantStatus.CONFIRMED] });

  it('sends a stored block back unchanged through the rupee text', () => {
    expect(toPaymentAmountText(stored)).toBe('25,000.00');
    const typed = withPaymentAmount(paid, toPaymentAmountText(stored));
    expect(toActivityExtensions(typed, 'APPLICANT').payment).toEqual(stored);
  });

  it('makes the activity self-service and adds no empty status', () => {
    const result = toActivityExtensions(
      activity('ACT-001', { payment: { enabled: true, amountPaise: 100, description: ' Jersey ', onSuccessStatus: null } }),
      'TOUR_RIDER',
    );
    expect(result).toEqual({
      payment: { enabled: true, amountPaise: 100, description: 'Jersey' },
      selfServiceAllowed: true,
    });
  });

  it('sends nothing when payment is off', () => {
    expect(toActivityExtensions(activity('ACT-001', { payment: { ...stored, enabled: false } }), 'APPLICANT'))
      .toEqual({});
  });

  it('leaves an invalid amount out', () => {
    expect(withPaymentAmount(paid, '25000.999').payment?.amountPaise).toBeUndefined();
  });
});

describe('payment validation', () => {
  const errorsOf = (patch: Partial<EventActivity>) =>
    Object.keys(validateActivityExtensions([activity('ACT-001', patch)], 'APPLICANT', DATES)).sort();

  it('accepts a complete payment', () => {
    expect(errorsOf({
      payment: { enabled: true, amountPaise: 100, description: 'Fee', onSuccessStatus: ApplicantStatus.TOUR_FEE_PAID },
      eligibleStatuses: [ApplicantStatus.CONFIRMED],
    })).toEqual([]);
  });

  it('requires an amount of at least one rupee and a description', () => {
    expect(errorsOf({ payment: { enabled: true, amountPaise: 99, description: ' ' } }))
      .toEqual(['ACT-001.paymentAmount', 'ACT-001.paymentDescription']);
    expect(errorsOf({ payment: { enabled: true, description: 'x'.repeat(201) } }))
      .toEqual(['ACT-001.paymentAmount', 'ACT-001.paymentDescription']);
  });

  it('rejects a status that is no longer reachable and a blocked activity', () => {
    expect(errorsOf({
      payment: { enabled: true, amountPaise: 100, description: 'Fee', onSuccessStatus: ApplicantStatus.TOUR_FEE_PAID },
      variantOptions: ['S', 'M'],
    })).toEqual(['ACT-001.payment', 'ACT-001.paymentStatus']);
  });

  it('ignores a payment that is off', () => {
    expect(errorsOf({ payment: { enabled: false } })).toEqual([]);
  });
});

describe('describePaymentAmountLimit', () => {
  it('shows the backend maximum in rupees', () => {
    expect(describePaymentAmountLimit('amountPaise must be at most 50000000'))
      .toBe('The payment amount must be at most ₹5,00,000.00');
    expect(describePaymentAmountLimit('Other message')).toBe('Other message');
  });
});
