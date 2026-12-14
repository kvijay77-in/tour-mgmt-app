/**
 * Refunds: what is left of each payment, the modes allowed, the form and the
 * request. The backend checks every rule again.
 * See docs/design/payments.md § Refunds.
 */

import type {
  CreateRefundRequest,
  PaymentAttempt,
  PaymentOrderDetail,
  PaymentRefund,
  RefundMode,
} from '../types/payments';
import { formatPaise, rupeesToPaise } from './money';
import type { PaymentsAccess } from './paymentVisibility';

export const MAX_REFUND_REASON_LENGTH = 500;
export const MAX_REFUND_REFERENCE_LENGTH = 100;

type RefundableOrder = Pick<PaymentOrderDetail, 'amountPaise' | 'attempts' | 'refunds' | 'latestAttempt'>;

export interface RefundableAttempt {
  attempt: PaymentAttempt;
  /** Each payment of an order is of the order amount */
  paidPaise: number;
  /** Refunded, or still being refunded */
  refundedPaise: number;
  remainingPaise: number;
}

/**
 * The payments with money left to refund, the one that paid the order first. A
 * duplicate payment is its own entry; a reversed one has nothing left.
 */
export function refundableAttempts(order: RefundableOrder): RefundableAttempt[] {
  return order.attempts
    .filter((attempt) => attempt.status === 'SUCCESS')
    .map((attempt) => {
      const refundedPaise = order.refunds
        .filter((refund) => refund.attemptId === attempt.attemptId && refund.status !== 'FAILED')
        .reduce((total, refund) => total + refund.amountPaise, 0);
      return {
        attempt,
        paidPaise: order.amountPaise,
        refundedPaise,
        remainingPaise: Math.max(order.amountPaise - refundedPaise, 0),
      };
    })
    .filter((item) => item.remainingPaise > 0)
    .sort((a, b) => Number(b.attempt.attemptId === order.latestAttempt?.attemptId)
      - Number(a.attempt.attemptId === order.latestAttempt?.attemptId));
}

/** Only a UPI payment can go back through the gateway. */
export function refundModes(attempt: Pick<PaymentAttempt, 'channel'>): RefundMode[] {
  return attempt.channel === 'UPI_INTENT' ? ['GATEWAY', 'OUTSIDE_GATEWAY'] : ['OUTSIDE_GATEWAY'];
}

/** Also while payments are off. */
export function canRefund(order: RefundableOrder, access: Pick<PaymentsAccess, 'refund'>): boolean {
  return access.refund && refundableAttempts(order).length > 0;
}

export function canRetryRefund(
  refund: Pick<PaymentRefund, 'status' | 'mode'>,
  access: Pick<PaymentsAccess, 'refund'>,
): boolean {
  return access.refund && refund.status === 'FAILED' && refund.mode === 'GATEWAY';
}

export interface RefundDraft {
  amount: string;
  reason: string;
  mode: RefundMode;
  /** OUTSIDE_GATEWAY only */
  reference: string;
}

export type RefundErrors = Partial<Record<'amount' | 'reason' | 'reference', string>>;

export function validateRefund(draft: RefundDraft, remainingPaise: number): RefundErrors {
  const errors: RefundErrors = {};
  const amount = rupeesToPaise(draft.amount);
  if (amount === null || amount === 0) errors.amount = 'Enter rupees above zero, with at most two decimals';
  else if (amount > remainingPaise) errors.amount = `At most ${formatPaise(remainingPaise)}`;

  const reason = draft.reason.trim();
  if (!reason) errors.reason = 'Required';
  else if (reason.length > MAX_REFUND_REASON_LENGTH) errors.reason = `At most ${MAX_REFUND_REASON_LENGTH} characters`;

  if (draft.mode === 'OUTSIDE_GATEWAY') {
    const reference = draft.reference.trim();
    if (!reference) errors.reference = 'Required';
    else if (reference.length > MAX_REFUND_REFERENCE_LENGTH) {
      errors.reference = `At most ${MAX_REFUND_REFERENCE_LENGTH} characters`;
    }
  }
  return errors;
}

/** Only for a draft that passed validation. A gateway refund takes no reference. */
export function buildRefundRequest(draft: RefundDraft, attemptId: string): CreateRefundRequest {
  return {
    amountPaise: rupeesToPaise(draft.amount)!,
    reason: draft.reason.trim(),
    mode: draft.mode,
    ...(draft.mode === 'OUTSIDE_GATEWAY' ? { reference: draft.reference.trim() } : null),
    attemptId,
  };
}

/** What happened to a refund just sent. */
export function refundOutcome(
  refund: Pick<PaymentRefund, 'status' | 'amountPaise'>,
): { kind: 'info' | 'error'; message: string } {
  const amount = formatPaise(refund.amountPaise);
  if (refund.status === 'SUCCESS') return { kind: 'info', message: `Refund of ${amount} recorded.` };
  if (refund.status === 'FAILED') {
    return { kind: 'error', message: `The refund of ${amount} failed at the gateway. It can be retried from the order.` };
  }
  return { kind: 'info', message: `Refund of ${amount} requested. It is pending until the gateway confirms it.` };
}
