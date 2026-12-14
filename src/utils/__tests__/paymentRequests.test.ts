import { describe, expect, it } from '@jest/globals';
import { EventDefinition, TourStatus } from '../../types/models';
import type { PaymentOrder } from '../../types/payments';
import {
  allowsPaymentRequests,
  buildPaymentRequest,
  expiresAtFor,
  filterParticipants,
  groupRequests,
  PaymentRequestDraft,
  pricedActivities,
  remindableOrderIds,
  reminderMessage,
  RequestParticipant,
  validatePaymentRequest,
} from '../paymentRequests';

const NOW = new Date(2026, 11, 14, 12, 0, 0);
const DRAFT: PaymentRequestDraft = { title: 'Jersey', amount: '1,500', expiresOn: '2026-12-20', notes: '' };
const validate = (change: Partial<PaymentRequestDraft> = {}, count = 1, max: number | null = 1_000_000) => (
  validatePaymentRequest({ ...DRAFT, ...change }, count, max, NOW)
);

describe('validatePaymentRequest', () => {
  it('accepts a complete request, also one that expires today', () => {
    expect(validate()).toEqual({});
    expect(validate({ expiresOn: '2026-12-14' })).toEqual({});
  });

  it('checks the title and notes lengths', () => {
    expect(validate({ title: ' ' }).title).toBe('Required');
    expect(validate({ title: 'x'.repeat(101) }).title).toBe('At most 100 characters');
    expect(validate({ notes: 'x'.repeat(501) }).notes).toBe('At most 500 characters');
  });

  it('keeps the amount between one rupee and the maximum', () => {
    expect(validate({ amount: 'abc' }).amount).toBeDefined();
    expect(validate({ amount: '0.99' }).amount).toBe('At least ₹1.00');
    expect(validate({ amount: '10000.01' }).amount).toBe('At most ₹10,000.00');
    expect(validate({ amount: '10000.01' }, 1, null)).toEqual({});
  });

  it('requires an expiry in the future', () => {
    expect(validate({ expiresOn: '2026-12-13' }).expiresOn).toBe('Must be today or later');
    expect(validate({ expiresOn: '2026-13-01' }).expiresOn).toBe('Use YYYY-MM-DD');
    expect(validate({ expiresOn: '' }).expiresOn).toBe('Use YYYY-MM-DD');
  });

  it('takes 1 to 200 participants', () => {
    expect(validate({}, 0).participants).toBe('Select at least one participant');
    expect(validate({}, 200)).toEqual({});
    expect(validate({}, 201).participants).toBe('Select at most 200');
  });
});

describe('buildPaymentRequest', () => {
  const participants = [{ participantType: 'TOUR_RIDER' as const, participantId: 'R57', name: 'Asha' }];

  it('sends paise, the end of the local day and only the participant identity', () => {
    expect(buildPaymentRequest({ ...DRAFT, title: ' Jersey ' }, participants)).toEqual({
      participants: [{ participantType: 'TOUR_RIDER', participantId: 'R57' }],
      title: 'Jersey',
      amountPaise: 150000,
      expiresAt: new Date(2026, 11, 20, 23, 59, 59).toISOString().replace('.000Z', 'Z'),
    });
  });

  it('includes notes when given', () => {
    expect(buildPaymentRequest({ ...DRAFT, notes: ' Size M ' }, participants).notes).toBe('Size M');
  });

  it('has no expiry for a date that does not exist', () => {
    expect(expiresAtFor('2026-02-30')).toBeNull();
  });
});

describe('participants', () => {
  const list: RequestParticipant[] = [
    { participantType: 'TOUR_RIDER', participantId: 'R10', name: 'Ravi' },
    { participantType: 'TOUR_RIDER', participantId: 'R2', name: 'Asha' },
    { participantType: 'APPLICANT', participantId: 'P1', name: 'Asha' },
  ];

  it('filters by type, name or ID and orders by number', () => {
    expect(filterParticipants(list, 'TOUR_RIDER', '').map((item) => item.participantId)).toEqual(['R2', 'R10']);
    expect(filterParticipants(list, 'TOUR_RIDER', 'ash').map((item) => item.participantId)).toEqual(['R2']);
    expect(filterParticipants(list, 'APPLICANT', 'p1')).toHaveLength(1);
  });
});

describe('list and reminders', () => {
  const order = (orderId: string, title: string, status: string, expiresAt = '2027-01-01T00:00:00Z') => (
    { orderId, title, status, expiresAt }
  ) as PaymentOrder;
  const orders = [
    order('a', 'Jersey', 'PAID'),
    order('b', 'Visa', 'OPEN'),
    order('c', 'Jersey', 'OPEN'),
    order('d', 'Jersey', 'OPEN', '2026-01-01T00:00:00Z'),
  ];

  it('groups by title and counts the paid ones', () => {
    expect(groupRequests(orders).map((group) => [group.title, group.orders.length, group.paidCount]))
      .toEqual([['Jersey', 3, 1], ['Visa', 1, 0]]);
  });

  it('reminds only open, unexpired requests', () => {
    expect(remindableOrderIds(orders, NOW)).toEqual(['b', 'c']);
  });

  it('lists enabled priced activities', () => {
    const events = [{
      eventId: 'E1',
      eventName: 'Arrival',
      activities: [
        { activityId: 'ACT-002', name: 'Kit', sequenceNo: 2, enabled: true, payment: { enabled: true, amountPaise: 500 } },
        { activityId: 'ACT-001', name: 'Badge', sequenceNo: 1, enabled: true },
        { activityId: 'ACT-003', name: 'Old', sequenceNo: 3, enabled: false, payment: { enabled: true, amountPaise: 1 } },
      ],
    }] as unknown as EventDefinition[];
    expect(pricedActivities(events))
      .toEqual([{ eventId: 'E1', activityId: 'ACT-002', label: 'Arrival · Kit', amountPaise: 500 }]);
  });

  it('allows requests on open, active and completed tours', () => {
    expect([TourStatus.OPEN, TourStatus.ACTIVE, TourStatus.COMPLETED].every(allowsPaymentRequests)).toBe(true);
    expect(allowsPaymentRequests(TourStatus.PLANNING)).toBe(false);
  });

  it('says how many were reminded', () => {
    expect(reminderMessage({ recipients: 0, truncated: false })).toContain('no reminder was sent');
    expect(reminderMessage({ recipients: 1, truncated: false })).toBe('Reminder sent to 1 participant.');
    expect(reminderMessage({ recipients: 1000, truncated: true })).toContain('Only the first 1000');
  });
});
