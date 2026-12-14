import { describe, expect, it } from '@jest/globals';
import type { PaymentOrder } from '../../types/payments';
import { applicantPaymentLines, ordersByApplicant, paymentLineStatus } from '../applicantPayments';
import type { ApplicantPayable } from '../offlinePayment';

const order = (patch: Partial<PaymentOrder> = {}) => ({
  orderId: 'ord_1',
  purpose: 'ACTIVITY',
  participantType: 'APPLICANT',
  participantId: 'P1',
  eventId: 'EVT',
  occurrenceId: 'EVT#1',
  activityId: 'FEE',
  title: 'Order title',
  amountPaise: 2_500_000,
  status: 'PAID',
  displayStatus: 'PAID',
  createdAt: '2026-01-01T00:00:00Z',
  ...patch,
}) as PaymentOrder;

const payable = (activityId: string): ApplicantPayable => ({
  eventId: 'EVT',
  occurrenceId: 'EVT#1',
  activityId,
  name: `Name ${activityId}`,
  amountPaise: 100_000,
});

const names = new Map([['EVT|FEE', 'Tour fee']]);

describe('ordersByApplicant', () => {
  it('groups activity orders of applicants only', () => {
    const result = ordersByApplicant([
      order(),
      order({ orderId: 'ord_2', participantId: 'P2' }),
      order({ orderId: 'ord_3', purpose: 'REQUEST' }),
      order({ orderId: 'ord_4', participantType: 'TOUR_RIDER', participantId: 'R1' }),
    ]);

    expect([...result.keys()]).toEqual(['P1', 'P2']);
    expect(result.get('P1')?.map((item) => item.orderId)).toEqual(['ord_1']);
  });
});

describe('applicantPaymentLines', () => {
  it('lists orders first, then what has no order yet', () => {
    const lines = applicantPaymentLines([order()], [payable('SHIRT')], names);

    expect(lines.map((line) => [line.name, line.order?.orderId ?? null, line.payable?.activityId ?? null])).toEqual([
      ['Tour fee', 'ord_1', null],
      ['Name SHIRT', null, 'SHIRT'],
    ]);
  });

  it('offers no second payment once an order is paid, expired, cancelled or reversed', () => {
    (['PAID', 'EXPIRED', 'CANCELLED', 'REVERSED'] as const).forEach((status) => {
      const lines = applicantPaymentLines([order({ status })], [payable('FEE')], names);

      expect(lines).toHaveLength(1);
      expect(lines[0].payable).toBeNull();
    });
  });

  it('keeps an unpaid order payable', () => {
    (['OPEN', 'IN_PROGRESS'] as const).forEach((status) => {
      const lines = applicantPaymentLines([order({ status })], [payable('FEE')], names);

      expect(lines).toHaveLength(1);
      expect(lines[0].payable?.activityId).toBe('FEE');
    });
  });

  it('falls back to the order title and shows payables while the status is unknown', () => {
    expect(applicantPaymentLines([order({ activityId: 'GONE' })], [], names)[0].name).toBe('Order title');
    expect(applicantPaymentLines(null, [payable('FEE')], names)).toMatchObject([{ order: null }]);
  });
});

describe('paymentLineStatus', () => {
  it('shows the display status of the order', () => {
    expect(paymentLineStatus({ order: order({ displayStatus: 'REFUNDED' }) }, true))
      .toEqual({ label: 'Refunded', tone: 'neutral' });
    expect(paymentLineStatus({ order: order() }, true)).toEqual({ label: 'Paid', tone: 'success' });
  });

  it('stays Paid when only a duplicate payment was returned', () => {
    const returned = order({ displayStatus: 'PARTLY_REFUNDED', paidPaise: 5_000_000, refundedPaise: 2_500_000 });

    expect(paymentLineStatus({ order: returned }, true)).toEqual({ label: 'Paid', tone: 'success' });
  });

  it('says Not paid only when the status is known', () => {
    expect(paymentLineStatus({ order: null }, true)).toEqual({ label: 'Not paid', tone: 'neutral' });
    expect(paymentLineStatus({ order: null }, false)).toBeNull();
  });
});
