/**
 * Payment exceptions: cases that need an organizer. Labels, what each one refers
 * to and which actions apply. See docs/design/payments.md § Exceptions.
 */

import type { PaymentException, PaymentExceptionType } from '../types/payments';
import { codeLabel, labelFor } from './paymentPresentation';
import type { PaymentsAccess } from './paymentVisibility';

export const MAX_RESOLUTION_NOTE_LENGTH = 500;

export const EXCEPTION_LABELS: Record<PaymentExceptionType, string> = {
  UNKNOWN_ATTEMPT: 'Unknown payment result',
  DUPLICATE_PAYMENT: 'Duplicate payment',
  OVERPAYMENT: 'Overpayment',
  LATE_COMPLETION: 'Paid late',
  STATUS_NOT_APPLIED: 'Status not applied',
  REFUND_FAILED: 'Refund failed',
  REVERSAL: 'Reversal',
  DISPUTE: 'Dispute',
  SETTLEMENT_MISSING: 'Settlement missing',
  SETTLEMENT_MISMATCH: 'Settlement amount mismatch',
  SETTLEMENT_UNKNOWN: 'Unknown settlement entry',
  BANK_LINE_UNMATCHED: 'Unmatched bank line',
};

const EXCEPTION_HINTS: Record<PaymentExceptionType, string> = {
  UNKNOWN_ATTEMPT: 'The gateway never gave a final result. Check with the provider.',
  DUPLICATE_PAYMENT: 'The same order was paid more than once. Refund the extra payment.',
  OVERPAYMENT: 'More was received than was due. Check the order and refund the difference.',
  LATE_COMPLETION: 'Money arrived after the payment window or expiry. Check whether to keep or refund it.',
  STATUS_NOT_APPLIED: 'The payment succeeded but the participant status could not be changed. Set it in Applicants.',
  REFUND_FAILED: 'The gateway did not make the refund. Retry it, or refund outside the gateway.',
  REVERSAL: 'The bank or provider took the payment back.',
  DISPUTE: 'The payer disputed the payment. Respond with the provider.',
  SETTLEMENT_MISSING: 'A payment has not appeared in any settlement. Check with the provider.',
  SETTLEMENT_MISMATCH: 'The settled amount differs from the payment.',
  SETTLEMENT_UNKNOWN: 'A settlement entry matches no payment here.',
  BANK_LINE_UNMATCHED: 'A bank statement line has no match. It clears when matched or ignored in Reconciliation.',
};

export function exceptionLabel(type: string): string {
  return labelFor(EXCEPTION_LABELS, type);
}

export function exceptionHint(type: string): string {
  return (EXCEPTION_HINTS as Record<string, string>)[type] ?? '';
}

/** Bank line entries have no exceptionId. */
export function exceptionKey(item: Pick<PaymentException, 'exceptionId' | 'lineId'>): string {
  return item.exceptionId ?? item.lineId ?? '';
}

/** Adds the next page, replacing cases that moved between pages. */
export function mergeExceptionPages(current: PaymentException[], next: PaymentException[]): PaymentException[] {
  const keys = new Set(next.map(exceptionKey));
  return [...current.filter((item) => !keys.has(exceptionKey(item))), ...next];
}

const DETAIL_LABELS: Record<string, string> = {
  attemptId: 'Payment attempt',
  refundId: 'Refund',
  reversalId: 'Reversal',
  settlementId: 'Settlement',
  providerRef: 'Provider reference',
  uploadId: 'Bank upload',
  failureCode: 'Failure',
  status: 'Status',
  type: 'Type',
};

/** The references and codes of a case, as "Label: value". */
export function exceptionDetails(details: Record<string, unknown> | null | undefined): string[] {
  return Object.entries(details ?? {})
    .filter(([, value]) => (typeof value === 'string' && value !== '') || typeof value === 'number')
    .map(([key, value]) => `${labelFor(DETAIL_LABELS, key)}: ${codeLabel(String(value))}`);
}

export function canResolveException(
  item: Pick<PaymentException, 'exceptionId' | 'status'>,
  access: Pick<PaymentsAccess, 'manage'>,
): boolean {
  return access.manage && item.status === 'OPEN' && Boolean(item.exceptionId);
}

export interface RefundReference {
  tourId: string;
  orderId: string;
  refundId: string;
}

/** The refund an open "refund failed" case can retry, or null. */
export function retryableRefund(
  item: Pick<PaymentException, 'type' | 'status' | 'tourId' | 'orderId' | 'details'>,
  access: Pick<PaymentsAccess, 'refund'>,
): RefundReference | null {
  const refundId = item.details?.refundId;
  if (!access.refund || item.type !== 'REFUND_FAILED' || item.status !== 'OPEN'
    || !item.tourId || !item.orderId || typeof refundId !== 'string') return null;
  return { tourId: item.tourId, orderId: item.orderId, refundId };
}

export interface ExceptionLinks {
  bankLine: { uploadId: string; lineId: string } | null;
  settlementId: string | null;
}

/** The reconciliation records a case refers to, for those who may open them. */
export function exceptionLinks(
  item: Pick<PaymentException, 'lineId' | 'details'>,
  access: Pick<PaymentsAccess, 'reconcile'>,
): ExceptionLinks {
  const { uploadId, settlementId } = item.details ?? {};
  return {
    bankLine: access.reconcile && item.lineId && typeof uploadId === 'string'
      ? { uploadId, lineId: item.lineId }
      : null,
    settlementId: access.reconcile && typeof settlementId === 'string' && settlementId ? settlementId : null,
  };
}

export function validateResolutionNote(note: string): string | null {
  const text = note.trim();
  if (!text) return 'Required';
  return text.length > MAX_RESOLUTION_NOTE_LENGTH ? `At most ${MAX_RESOLUTION_NOTE_LENGTH} characters` : null;
}
