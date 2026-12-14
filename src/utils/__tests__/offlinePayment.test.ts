import { describe, expect, it } from '@jest/globals';
import {
  ActivityOutcome,
  ApplicantStatus,
  EventActivity,
  EventDefinition,
  EventOccurrence,
  OccurrenceStatus,
} from '../../types/models';
import type { ApplicantEventContext } from '../applicantActions';
import { createActionKeys } from '../idempotency';
import {
  applicantPayables,
  buildOfflinePaymentRequest,
  canRecordRequestPayment,
  canRecordRiderPayment,
  OfflinePaymentTarget,
  validateOfflinePayment,
} from '../offlinePayment';

const activity = (activityId: string, change: Partial<EventActivity> = {}): EventActivity => ({
  activityId,
  name: activityId,
  sequenceNo: Number(activityId.slice(-1)),
  enabled: true,
  mandatory: false,
  allowedTypeCodes: [],
  allowOptOut: false,
  prerequisiteActivityIds: [],
  restrictToAssignedUsers: false,
  variantOptions: [],
  notes: '',
  payment: { enabled: true, amountPaise: 150000 },
  ...change,
});

const event = (activities: EventActivity[], participantScope?: 'APPLICANT') => ({
  eventId: 'E1',
  participantScope,
  activities,
}) as unknown as EventDefinition;

const occurrence = (status: OccurrenceStatus, change: Partial<EventOccurrence> = {}) => ({
  occurrenceId: 'E1#2026-12-01#1',
  status,
  ...change,
}) as unknown as EventOccurrence;

describe('validateOfflinePayment', () => {
  const draft = { method: 'CASH' as const, reference: 'R-1', paidOn: '2026-12-14' };

  it('accepts a reference and a date up to today (UTC)', () => {
    expect(validateOfflinePayment(draft, '2026-12-14')).toEqual({});
    expect(validateOfflinePayment({ ...draft, paidOn: '2026-11-30' }, '2026-12-14')).toEqual({});
  });

  it('requires a reference of at most 100 characters', () => {
    expect(validateOfflinePayment({ ...draft, reference: '  ' }, '2026-12-14')).toEqual({ reference: 'Required' });
    expect(validateOfflinePayment({ ...draft, reference: 'x'.repeat(101) }, '2026-12-14').reference)
      .toBe('At most 100 characters');
  });

  it('rejects dates that do not exist or are in the future', () => {
    expect(validateOfflinePayment({ ...draft, paidOn: '2026-02-30' }, '2026-12-14').paidOn).toBe('Use YYYY-MM-DD');
    expect(validateOfflinePayment({ ...draft, paidOn: '14/12/2026' }, '2026-12-14').paidOn).toBe('Use YYYY-MM-DD');
    expect(validateOfflinePayment({ ...draft, paidOn: '2026-12-15' }, '2026-12-14').paidOn)
      .toBe('Cannot be after 2026-12-14');
  });
});

describe('buildOfflinePaymentRequest', () => {
  const draft = { method: 'BANK_TRANSFER' as const, reference: ' 412345678901 ', paidOn: '2026-12-14' };
  const target = (subject: OfflinePaymentTarget['subject']): OfflinePaymentTarget => (
    { title: 'Fee', participantId: 'P1', amountPaise: 100, subject }
  );

  it('sends the order or the activity, never an amount', () => {
    expect(buildOfflinePaymentRequest(target({ orderId: 'ord_1' }), draft))
      .toEqual({ orderId: 'ord_1', method: 'BANK_TRANSFER', reference: '412345678901', paidOn: '2026-12-14' });
    const activityTarget = {
      eventId: 'E1', occurrenceId: 'E1#2026-12-01#1', activityId: 'ACT-001',
      participantType: 'APPLICANT' as const, participantId: 'P1',
    };
    expect(buildOfflinePaymentRequest(target(activityTarget), draft))
      .toEqual({ ...activityTarget, method: 'BANK_TRANSFER', reference: '412345678901', paidOn: '2026-12-14' });
  });
});

describe('createActionKeys', () => {
  it('keeps the key for the same details and replaces it when they change', () => {
    let next = 0;
    const keyFor = createActionKeys(() => `key-${next += 1}`);
    expect(keyFor({ reference: 'a' })).toBe('key-1');
    expect(keyFor({ reference: 'a' })).toBe('key-1');
    expect(keyFor({ reference: 'b' })).toBe('key-2');
  });
});

describe('applicantPayables', () => {
  const confirmed = [ApplicantStatus.CONFIRMED];
  const contexts = (status = OccurrenceStatus.ACTIVE, change: Partial<EventOccurrence> = {}): ApplicantEventContext[] => [{
    event: event([
      activity('ACT-002', { eligibleStatuses: confirmed }),
      activity('ACT-001', { eligibleStatuses: confirmed }),
      activity('ACT-003', { eligibleStatuses: confirmed, payment: { enabled: false } }),
      activity('ACT-004', { eligibleStatuses: [ApplicantStatus.PRE_REGISTERED] }),
    ], 'APPLICANT'),
    occurrence: occurrence(status, change),
  }];

  it('lists priced activities open to the applicant status, in sequence order', () => {
    expect(applicantPayables(contexts(), { status: ApplicantStatus.CONFIRMED })).toEqual([
      expect.objectContaining({ activityId: 'ACT-001', amountPaise: 150000, occurrenceId: 'E1#2026-12-01#1' }),
      expect.objectContaining({ activityId: 'ACT-002' }),
    ]);
  });

  it('leaves out activities switched off on the occurrence', () => {
    const off = { activityOverrides: [{ activityId: 'ACT-001', enabled: false }] } as Partial<EventOccurrence>;
    expect(applicantPayables(contexts(OccurrenceStatus.ACTIVE, off), { status: ApplicantStatus.CONFIRMED })
      .map((item) => item.activityId)).toEqual(['ACT-002']);
  });

  it('is empty without an active occurrence or an eligible status', () => {
    expect(applicantPayables(contexts(OccurrenceStatus.COMPLETED), { status: ApplicantStatus.CONFIRMED })).toEqual([]);
    expect(applicantPayables(contexts(), { status: ApplicantStatus.WITHDRAWN })).toEqual([]);
  });
});

describe('canRecordRiderPayment', () => {
  const riderEvent = event([activity('ACT-001'), activity('ACT-002', { payment: undefined })]);
  const active = occurrence(OccurrenceStatus.ACTIVE);

  it('allows a pending priced activity on an active occurrence', () => {
    expect(canRecordRiderPayment(riderEvent, active, 'ACT-001', 'PENDING')).toBe(true);
  });

  it('refuses otherwise', () => {
    expect(canRecordRiderPayment(riderEvent, active, 'ACT-002', 'PENDING')).toBe(false);
    expect(canRecordRiderPayment(riderEvent, active, 'ACT-001', ActivityOutcome.COMPLETED)).toBe(false);
    expect(canRecordRiderPayment(riderEvent, active, 'ACT-001', 'BLOCKED')).toBe(false);
    expect(canRecordRiderPayment(riderEvent, occurrence(OccurrenceStatus.PLANNED), 'ACT-001', 'PENDING')).toBe(false);
    expect(canRecordRiderPayment(event([activity('ACT-001')], 'APPLICANT'), active, 'ACT-001', 'PENDING')).toBe(false);
  });
});

describe('canRecordRequestPayment', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  const order = { purpose: 'REQUEST' as const, status: 'OPEN' as const, expiresAt: '2026-12-20T00:00:00Z' };
  const manage = { manage: true };

  it('allows an unpaid, unexpired request', () => {
    expect(canRecordRequestPayment(order, manage, now)).toBe(true);
    expect(canRecordRequestPayment({ ...order, status: 'IN_PROGRESS' }, manage, now)).toBe(true);
  });

  it('refuses paid, expired and activity orders, and users without permission', () => {
    expect(canRecordRequestPayment({ ...order, status: 'PAID' }, manage, now)).toBe(false);
    expect(canRecordRequestPayment({ ...order, expiresAt: '2026-12-13T00:00:00Z' }, manage, now)).toBe(false);
    expect(canRecordRequestPayment({ ...order, purpose: 'ACTIVITY' }, manage, now)).toBe(false);
    expect(canRecordRequestPayment(order, { manage: false }, now)).toBe(false);
  });
});
