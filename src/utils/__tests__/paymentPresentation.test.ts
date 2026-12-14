import { describe, expect, it } from '@jest/globals';
import type { PaymentDisplayStatus, PaymentOrder, PaymentOrderDetail } from '../../types/payments';
import {
  actorLabel,
  buildOrderFilters,
  canCancelRequest,
  codeLabel,
  EMPTY_ORDER_FILTERS,
  FLAG_LABELS,
  formatDateTime,
  formatTimeline,
  groupByEvent,
  labelFor,
  mergeOrderPages,
  ORDER_STATUS_LABELS,
  ordersExportFileName,
  statusTone,
  SummaryActivity,
  participantPaymentStatus,
  recordPaymentStatus,
} from '../paymentPresentation';

const noStaff = () => null;

describe('labels', () => {
  it('labels statuses, display statuses and flags', () => {
    expect(labelFor(ORDER_STATUS_LABELS, 'IN_PROGRESS')).toBe('In progress');
    expect(labelFor(ORDER_STATUS_LABELS, 'PARTLY_REFUNDED')).toBe('Partly refunded');
    expect(labelFor(FLAG_LABELS, 'LATE_COMPLETION')).toBe('Paid late');
    expect(codeLabel('BANK_TRANSFER')).toBe('Bank transfer');
  });

  it('shows values it does not know as they are', () => {
    expect(labelFor(ORDER_STATUS_LABELS, 'ON_HOLD')).toBe('ON_HOLD');
    expect(statusTone('ON_HOLD' as never)).toBe('neutral');
  });

  it('formats times in device-local time and tolerates missing values', () => {
    expect(formatDateTime(new Date(2026, 11, 5, 9, 7).toISOString())).toBe('2026-12-05 09:07');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('soon')).toBe('soon');
  });
});

describe('timeline', () => {
  const order = {
    profileId: 'profile-1',
    participantName: 'Asha',
    attempts: [{ attemptId: 'att_1', channel: 'OFFLINE', offlineMethod: 'CASH', offlineReference: 'R-9', utr: null }],
    refunds: [{ refundId: 'rfd_1', amountPaise: 50000 }],
    timeline: [
      { at: '2026-12-05T10:00:00Z', type: 'ORDER_CREATED', actor: 'profile-1', from: null, to: 'OPEN' },
      { at: '2026-12-05T10:05:00Z', type: 'PAYMENT_SUCCEEDED', actor: 'sub-1', from: 'OPEN', to: 'PAID', details: { attemptId: 'att_1' } },
      { at: '2026-12-06T10:00:00Z', type: 'REFUND_FAILED', actor: 'SYSTEM', from: null, to: null, details: { refundId: 'rfd_1', attemptId: 'att_x' } },
      { at: '2026-12-07T10:00:00Z', type: 'SOMETHING_NEW', actor: 'GATEWAY', from: null, to: null, details: { status: 'LOST', amountPaise: 250, nested: {} } },
    ],
  } as unknown as PaymentOrderDetail;

  const lines = formatTimeline(order, (sub) => (sub === 'sub-1' ? 'Ravi' : null));

  it('names the event, the actor and the status change', () => {
    expect(lines.map((line) => line.title))
      .toEqual(['Order created', 'Payment received', 'Refund failed', 'SOMETHING_NEW']);
    expect(lines.map((line) => line.actor)).toEqual(['Asha', 'Ravi', 'System', 'Gateway']);
    expect(lines.map((line) => line.change)).toEqual(['Open', 'Open → Paid', null, null]);
  });

  it('shows amounts and references in place of internal IDs', () => {
    expect(lines[1].details).toEqual(['Cash, reference R-9']);
    expect(lines[2].details).toEqual(['Refund of ₹500.00']);
    expect(lines[3].details).toEqual(['status: Lost', 'amount: ₹2.50']);
  });

  it('shows an unknown actor as it is', () => {
    expect(actorLabel('sub-2', order, noStaff)).toBe('sub-2');
    expect(actorLabel('profile-1', { profileId: 'profile-1' }, noStaff)).toBe('Participant');
  });
});

describe('buildOrderFilters', () => {
  it('sends nothing for an empty form', () => {
    expect(buildOrderFilters(EMPTY_ORDER_FILTERS)).toEqual({ filters: {}, errors: {} });
  });

  it('trims text and keeps every set filter', () => {
    expect(buildOrderFilters({
      status: 'PAID',
      purpose: 'ACTIVITY',
      eventId: 'EVT-REGISTRATION',
      activityId: 'ACT-003',
      participantId: ' P12 ',
      from: '2026-12-01',
      to: '2026-12-01',
      q: '  asha  ',
    })).toEqual({
      filters: {
        status: 'PAID',
        purpose: 'ACTIVITY',
        eventId: 'EVT-REGISTRATION',
        activityId: 'ACT-003',
        participantId: 'P12',
        from: '2026-12-01',
        to: '2026-12-01',
        q: 'asha',
      },
      errors: {},
    });
  });

  it('rejects dates that do not exist or are out of order', () => {
    expect(buildOrderFilters({ ...EMPTY_ORDER_FILTERS, from: '2026-02-30', to: '1/12/2026' }).errors)
      .toEqual({ from: 'Use YYYY-MM-DD', to: 'Use YYYY-MM-DD' });
    expect(buildOrderFilters({ ...EMPTY_ORDER_FILTERS, from: '2026-12-02', to: '2026-12-01' }).errors)
      .toEqual({ to: 'Must not be before the start date' });
  });
});

describe('order list', () => {
  const order = (orderId: string, title = orderId) => ({ orderId, title }) as PaymentOrder;

  it('adds a page without repeating an order', () => {
    expect(mergeOrderPages([order('a'), order('b', 'old')], [order('b', 'new'), order('c')])
      .map((item) => item.title)).toEqual(['a', 'new', 'c']);
  });

  it('names the export after the tour and day', () => {
    expect(ordersExportFileName('TOT/2027', '2026-12-14')).toBe('payment-orders-TOT_2027-2026-12-14.csv');
  });

  it('allows cancelling only an open request, with the manage permission', () => {
    const manage = { manage: true };
    expect(canCancelRequest({ purpose: 'REQUEST', status: 'OPEN' }, manage)).toBe(true);
    expect(canCancelRequest({ purpose: 'REQUEST', status: 'IN_PROGRESS' }, manage)).toBe(false);
    expect(canCancelRequest({ purpose: 'REQUEST', status: 'PAID' }, manage)).toBe(false);
    expect(canCancelRequest({ purpose: 'ACTIVITY', status: 'OPEN' }, manage)).toBe(false);
    expect(canCancelRequest({ purpose: 'REQUEST', status: 'OPEN' }, { manage: false })).toBe(false);
  });
});

describe('groupByEvent', () => {
  const row = (eventId: string, activityId: string, paise: number): SummaryActivity => ({
    eventId,
    activityId,
    title: activityId,
    collectedPaise: paise,
    pendingPaise: 1,
    failedPaise: 0,
    refundedPaise: 0,
    netPaise: paise,
  });

  it('totals activities under their event, sorted by event name', () => {
    const events = groupByEvent(
      [row('E2', 'A1', 100), row('E1', 'A1', 200), row('E2', 'A2', 300)],
      new Map([['E2', 'Arrival']]),
    );
    expect(events.map((event) => [event.eventName, event.collectedPaise, event.pendingPaise, event.activities.length]))
      .toEqual([['Arrival', 400, 2, 2], ['E1', 200, 1, 1]]);
  });

  it('is empty without payments', () => {
    expect(groupByEvent([], new Map())).toEqual([]);
  });
});

describe('payment status of a participant', () => {
  const order = (displayStatus: PaymentDisplayStatus, paidPaise: number, refundedPaise: number) => ({
    displayStatus,
    amountPaise: 1000,
    paidPaise,
    refundedPaise,
  });

  it('shows Paid when a refunded duplicate leaves the price covered', () => {
    expect(participantPaymentStatus(order('PARTLY_REFUNDED', 2000, 1000))).toBe('PAID');
    expect(participantPaymentStatus(order('PARTLY_REFUNDED', 1000, 100))).toBe('PARTLY_REFUNDED');
    expect(participantPaymentStatus(order('REFUNDED', 1000, 1000))).toBe('REFUNDED');
    expect(participantPaymentStatus(order('OPEN', 0, 0))).toBe('OPEN');
  });

  it('keeps a payment record Paid unless money was taken back', () => {
    expect(recordPaymentStatus(order('PAID', 1000, 0))).toBe('PAID');
    // Read before the payment reached the order.
    expect(recordPaymentStatus(order('OPEN', 0, 0))).toBe('PAID');
    expect(recordPaymentStatus(order('PARTLY_REFUNDED', 1000, 100))).toBe('PARTLY_REFUNDED');
    expect(recordPaymentStatus(order('REFUNDED', 1000, 1000))).toBe('REFUNDED');
    expect(recordPaymentStatus(order('REVERSED', 0, 0))).toBe('REVERSED');
  });
});
