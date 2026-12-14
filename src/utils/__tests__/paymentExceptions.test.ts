import { describe, expect, it } from '@jest/globals';
import type { PaymentException } from '../../types/payments';
import {
  canResolveException,
  EXCEPTION_LABELS,
  exceptionDetails,
  exceptionHint,
  exceptionKey,
  exceptionLabel,
  mergeExceptionPages,
  retryableRefund,
  validateResolutionNote,
  exceptionLinks,
} from '../paymentExceptions';

const item = (change: Partial<PaymentException> = {}) => ({
  exceptionId: 'exc_1',
  type: 'REFUND_FAILED',
  status: 'OPEN',
  tourId: 'TOT-1',
  orderId: 'ord_1',
  details: { refundId: 'rfd_1' },
  ...change,
}) as PaymentException;

describe('exception labels', () => {
  it('has a label and a hint for every type', () => {
    for (const type of Object.keys(EXCEPTION_LABELS)) {
      expect(exceptionLabel(type)).not.toBe(type);
      expect(exceptionHint(type)).not.toBe('');
    }
  });

  it('shows an unknown type as it is, without a hint', () => {
    expect(exceptionLabel('NEW_CASE')).toBe('NEW_CASE');
    expect(exceptionHint('NEW_CASE')).toBe('');
  });

  it('lists references and codes', () => {
    expect(exceptionDetails({ refundId: 'rfd_1', failureCode: 'GATEWAY_ERROR', other: {}, empty: '' }))
      .toEqual(['Refund: rfd_1', 'Failure: Gateway error']);
    expect(exceptionDetails(null)).toEqual([]);
  });
});

describe('exception list', () => {
  const bankLine = item({ exceptionId: undefined, lineId: 'upl_1-0003', type: 'BANK_LINE_UNMATCHED' });

  it('keys bank lines by their line and merges pages without repeats', () => {
    expect(exceptionKey(bankLine)).toBe('upl_1-0003');
    expect(mergeExceptionPages([item(), bankLine], [bankLine, item({ exceptionId: 'exc_2' })]).map(exceptionKey))
      .toEqual(['exc_1', 'upl_1-0003', 'exc_2']);
  });

  it('resolves only open cases with an ID, with the manage permission', () => {
    expect(canResolveException(item(), { manage: true })).toBe(true);
    expect(canResolveException(item(), { manage: false })).toBe(false);
    expect(canResolveException(item({ status: 'RESOLVED' }), { manage: true })).toBe(false);
    expect(canResolveException(bankLine, { manage: true })).toBe(false);
  });

  it('retries only an open failed refund that can be identified', () => {
    const access = { refund: true };
    expect(retryableRefund(item(), access)).toEqual({ tourId: 'TOT-1', orderId: 'ord_1', refundId: 'rfd_1' });
    expect(retryableRefund(item(), { refund: false })).toBeNull();
    expect(retryableRefund(item({ type: 'DUPLICATE_PAYMENT' }), access)).toBeNull();
    expect(retryableRefund(item({ status: 'RESOLVED' }), access)).toBeNull();
    expect(retryableRefund(item({ details: {} }), access)).toBeNull();
  });

  it('needs a note of at most 500 characters', () => {
    expect(validateResolutionNote(' Refunded ')).toBeNull();
    expect(validateResolutionNote('  ')).toBe('Required');
    expect(validateResolutionNote('x'.repeat(501))).toBe('At most 500 characters');
  });
});

describe('exceptionLinks', () => {
  const access = { reconcile: true };

  it('links an unmatched bank line and a settlement case', () => {
    expect(exceptionLinks({ lineId: 'upl_1-0003', details: { uploadId: 'upl_1' } }, access))
      .toEqual({ bankLine: { uploadId: 'upl_1', lineId: 'upl_1-0003' }, settlementId: null });
    expect(exceptionLinks({ details: { settlementId: 'stl_1' } }, access))
      .toEqual({ bankLine: null, settlementId: 'stl_1' });
  });

  it('offers nothing without the permission or the references', () => {
    const none = { bankLine: null, settlementId: null };
    expect(exceptionLinks({ lineId: 'l', details: { uploadId: 'u', settlementId: 's' } }, { reconcile: false }))
      .toEqual(none);
    expect(exceptionLinks({ details: { attemptId: 'a' } }, access)).toEqual(none);
  });
});
