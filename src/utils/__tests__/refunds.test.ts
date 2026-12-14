import { describe, expect, it } from '@jest/globals';
import type { PaymentAttempt, PaymentOrderDetail, PaymentRefund } from '../../types/payments';
import {
  buildRefundRequest,
  canRefund,
  canRetryRefund,
  refundableAttempts,
  RefundDraft,
  refundModes,
  refundOutcome,
  validateRefund,
} from '../refunds';

const attempt = (attemptId: string, change: Partial<PaymentAttempt> = {}) => (
  { attemptId, channel: 'UPI_INTENT', status: 'SUCCESS', ...change } as PaymentAttempt
);
const refund = (attemptId: string, amountPaise: number, status: PaymentRefund['status']) => (
  { attemptId, amountPaise, status, mode: 'GATEWAY' } as PaymentRefund
);
const order = (attempts: PaymentAttempt[], refunds: PaymentRefund[] = [], latest = attempts[0]) => (
  { amountPaise: 10000, attempts, refunds, latestAttempt: latest ?? null } as PaymentOrderDetail
);

describe('refundableAttempts', () => {
  it('takes off successful and pending refunds but not failed ones', () => {
    const [item] = refundableAttempts(order([attempt('a')], [
      refund('a', 1000, 'SUCCESS'),
      refund('a', 2000, 'PENDING'),
      refund('a', 500, 'REQUESTED'),
      refund('a', 9000, 'FAILED'),
    ]));
    expect(item).toMatchObject({ paidPaise: 10000, refundedPaise: 3500, remainingPaise: 6500 });
  });

  it('offers each duplicate payment, the paying one first', () => {
    const paying = attempt('b');
    expect(refundableAttempts(order([attempt('a'), paying], [], paying)).map((item) => item.attempt.attemptId))
      .toEqual(['b', 'a']);
  });

  it('has nothing for unsuccessful, reversed or fully refunded payments', () => {
    expect(refundableAttempts(order([attempt('a', { status: 'FAILED' }), attempt('b', { status: 'REVERSED' })])))
      .toEqual([]);
    expect(refundableAttempts(order([attempt('a')], [refund('a', 10000, 'SUCCESS')]))).toEqual([]);
  });
});

describe('refund rules', () => {
  it('sends only UPI payments back through the gateway', () => {
    expect(refundModes({ channel: 'UPI_INTENT' })).toEqual(['GATEWAY', 'OUTSIDE_GATEWAY']);
    expect(refundModes({ channel: 'OFFLINE' })).toEqual(['OUTSIDE_GATEWAY']);
  });

  it('needs the permission and something left', () => {
    expect(canRefund(order([attempt('a')]), { refund: true })).toBe(true);
    expect(canRefund(order([attempt('a')]), { refund: false })).toBe(false);
    expect(canRefund(order([]), { refund: true })).toBe(false);
  });

  it('retries only a failed gateway refund', () => {
    expect(canRetryRefund({ status: 'FAILED', mode: 'GATEWAY' }, { refund: true })).toBe(true);
    expect(canRetryRefund({ status: 'PENDING', mode: 'GATEWAY' }, { refund: true })).toBe(false);
    expect(canRetryRefund({ status: 'FAILED', mode: 'OUTSIDE_GATEWAY' }, { refund: true })).toBe(false);
    expect(canRetryRefund({ status: 'FAILED', mode: 'GATEWAY' }, { refund: false })).toBe(false);
  });
});

describe('refund form', () => {
  const draft: RefundDraft = { amount: '50', reason: 'Downgrade', mode: 'GATEWAY', reference: '' };

  it('accepts up to what remains', () => {
    expect(validateRefund(draft, 5000)).toEqual({});
    expect(validateRefund({ ...draft, amount: '50.01' }, 5000).amount).toBe('At most ₹50.00');
    expect(validateRefund({ ...draft, amount: '0' }, 5000).amount).toBeDefined();
    expect(validateRefund({ ...draft, amount: '-1' }, 5000).amount).toBeDefined();
  });

  it('requires a reason, and a reference outside the gateway', () => {
    expect(validateRefund({ ...draft, reason: ' ' }, 5000).reason).toBe('Required');
    expect(validateRefund({ ...draft, reason: 'x'.repeat(501) }, 5000).reason).toBe('At most 500 characters');
    expect(validateRefund({ ...draft, mode: 'OUTSIDE_GATEWAY' }, 5000).reference).toBe('Required');
    expect(validateRefund({ ...draft, mode: 'OUTSIDE_GATEWAY', reference: 'x'.repeat(101) }, 5000).reference)
      .toBe('At most 100 characters');
  });

  it('sends a reference only outside the gateway', () => {
    expect(buildRefundRequest({ ...draft, reference: 'ignored' }, 'att_1'))
      .toEqual({ amountPaise: 5000, reason: 'Downgrade', mode: 'GATEWAY', attemptId: 'att_1' });
    expect(buildRefundRequest({ ...draft, mode: 'OUTSIDE_GATEWAY', reference: ' UTR1 ' }, 'att_1').reference)
      .toBe('UTR1');
  });

  it('says whether a sent refund is done, pending or failed', () => {
    expect(refundOutcome({ status: 'SUCCESS', amountPaise: 100 }).message).toContain('recorded');
    expect(refundOutcome({ status: 'PENDING', amountPaise: 100 }).message).toContain('pending');
    expect(refundOutcome({ status: 'FAILED', amountPaise: 100 }).kind).toBe('error');
  });
});
