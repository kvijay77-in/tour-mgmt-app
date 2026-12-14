import { describe, expect, it } from '@jest/globals';
import type { BankLineStatus, PaymentAttempt, PaymentOrder, PaymentOrderDetail, Settlement } from '../../types/payments';
import {
  allowedTargetTypes,
  canIgnore,
  canMatch,
  canUnmatch,
  describeOrderTarget,
  MatchCandidate,
  matchTotals,
  MAX_MATCH_TARGETS,
  orderCandidates,
  settlementCandidates,
  toggleSelection,
  validateIgnoreReason,
} from '../bankMatching';

const CREDIT = { creditPaise: 500000, debitPaise: 0 };
const DEBIT = { creditPaise: 0, debitPaise: 100000 };

const attempt = (change: Partial<PaymentAttempt> = {}): PaymentAttempt => ({
  attemptId: 'att_1',
  channel: 'OFFLINE',
  status: 'SUCCESS',
  provider: null,
  mode: null,
  utr: null,
  maskedVpa: null,
  failureCode: null,
  offlineMethod: 'BANK_TRANSFER',
  offlineReference: 'NEFT123456',
  paidOn: '2026-12-06',
  createdAt: '2026-12-06T10:00:00Z',
  ...change,
});

const order = (change: Partial<PaymentOrder> = {}): PaymentOrder => ({
  orderId: 'ord_1',
  purpose: 'ACTIVITY',
  tourId: 'TOT-2027',
  participantType: 'APPLICANT',
  participantId: 'P12',
  participantName: 'J Doe',
  eventId: null,
  occurrenceId: null,
  activityId: null,
  activityKey: null,
  title: 'Tour fee',
  notes: null,
  amountPaise: 250000,
  currency: 'INR',
  status: 'PAID',
  displayStatus: 'PAID',
  paidPaise: 250000,
  refundedPaise: 0,
  flags: [],
  expiresAt: null,
  paidAt: null,
  createdAt: '2026-12-05T10:00:00Z',
  updatedAt: '2026-12-05T10:00:00Z',
  latestAttempt: attempt(),
  refunds: [
    { refundId: 'rfd_out', attemptId: 'att_1', amountPaise: 100000, status: 'SUCCESS', mode: 'OUTSIDE_GATEWAY', createdAt: '2026-12-07T10:00:00Z' },
    { refundId: 'rfd_gw', attemptId: 'att_1', amountPaise: 50000, status: 'SUCCESS', mode: 'GATEWAY', createdAt: '2026-12-07T10:00:00Z' },
  ],
  ...change,
});

const transfer = (id: string, amountPaise: number): MatchCandidate => ({
  target: { type: 'OFFLINE_ATTEMPT', id, tourId: 'TOT-2027', orderId: `ord_${id}` },
  amountPaise,
  title: id,
  detail: '',
});

const settlement = (id: string, bankMatchStatus: Settlement['bankMatchStatus']): Settlement => ({
  settlementId: id, provider: 'mock', providerRef: `ref_${id}`, utr: null, date: '2026-12-06',
  grossPaise: 100, feesPaise: 2, taxPaise: 1, netPaise: 97, bankMatchStatus,
});

describe('line rules', () => {
  it('matches a credit to money received and a debit to an outside refund', () => {
    expect(allowedTargetTypes(CREDIT)).toEqual(['SETTLEMENT', 'OFFLINE_ATTEMPT']);
    expect(allowedTargetTypes(DEBIT)).toEqual(['REFUND']);
  });

  it.each<[BankLineStatus, boolean]>([
    ['UNMATCHED', true], ['SUGGESTED', true], ['MATCHED', false], ['MANUAL', false], ['IGNORED', false],
  ])('%s: match and ignore %p, otherwise unmatch', (matchStatus, open) => {
    expect(canMatch({ matchStatus })).toBe(open);
    expect(canIgnore({ matchStatus })).toBe(open);
    expect(canUnmatch({ matchStatus })).toBe(!open);
  });

  it('requires a short reason to ignore', () => {
    expect(validateIgnoreReason('  ')).toBe('Required');
    expect(validateIgnoreReason('a'.repeat(501))).not.toBeNull();
    expect(validateIgnoreReason('Vendor payment')).toBeNull();
  });
});

describe('match candidates', () => {
  it('offers settlements no line has, at their net amount', () => {
    const found = settlementCandidates([settlement('a', 'UNMATCHED'), settlement('b', 'MATCHED'), settlement('c', 'SUGGESTED')]);
    expect(found.map((item) => item.target.id)).toEqual(['a', 'c']);
    expect(found[0].amountPaise).toBe(97);
  });

  it('offers bank transfers only, with the order amount and reference', () => {
    const found = orderCandidates([
      order(),
      order({ orderId: 'cash', latestAttempt: attempt({ offlineMethod: 'CASH' }) }),
      order({ orderId: 'upi', latestAttempt: attempt({ channel: 'UPI_INTENT', offlineMethod: null }) }),
      order({ orderId: 'none', latestAttempt: null }),
    ], 'OFFLINE_ATTEMPT');
    expect(found).toEqual([{
      target: { type: 'OFFLINE_ATTEMPT', id: 'att_1', tourId: 'TOT-2027', orderId: 'ord_1' },
      amountPaise: 250000,
      title: 'J Doe (P12)',
      detail: 'Tour fee · Ref NEFT123456 · 2026-12-06',
    }]);
  });

  it('offers successful refunds made outside the gateway only', () => {
    const found = orderCandidates([order()], 'REFUND');
    expect(found.map((item) => [item.target.id, item.amountPaise])).toEqual([['rfd_out', 100000]]);
  });

  it('describes one attempt or refund of an order', () => {
    const detail: PaymentOrderDetail = {
      ...order({ latestAttempt: null }), attempts: [attempt({ attemptId: 'att_2' })], reversals: [], timeline: [],
    };
    const ids = { tourId: 'TOT-2027', orderId: 'ord_1' };
    expect(describeOrderTarget(detail, { type: 'OFFLINE_ATTEMPT', id: 'att_2', ...ids })?.amountPaise).toBe(250000);
    expect(describeOrderTarget(detail, { type: 'REFUND', id: 'rfd_out', ...ids })?.amountPaise).toBe(100000);
    expect(describeOrderTarget(detail, { type: 'OFFLINE_ATTEMPT', id: 'gone', ...ids })).toBeNull();
    expect(describeOrderTarget(detail, { type: 'REFUND', id: 'rfd_gw', ...ids })).toBeNull();
  });
});

describe('selection', () => {
  it('collects several offline payments and toggles one off', () => {
    const two = toggleSelection(toggleSelection([], transfer('a', 1)), transfer('b', 2));
    expect(two.map((item) => item.target.id)).toEqual(['a', 'b']);
    expect(toggleSelection(two, transfer('a', 1)).map((item) => item.target.id)).toEqual(['b']);
  });

  it('keeps a single settlement', () => {
    const [first, second] = settlementCandidates([settlement('a', 'UNMATCHED'), settlement('b', 'UNMATCHED')]);
    expect(toggleSelection([first], second)).toEqual([second]);
  });

  it('stops at the target limit', () => {
    const full = Array.from({ length: MAX_MATCH_TARGETS }, (_, index) => transfer(String(index), 1));
    expect(toggleSelection(full, transfer('extra', 1))).toHaveLength(MAX_MATCH_TARGETS);
  });

  it('compares the selected total with the line amount', () => {
    expect(matchTotals(CREDIT, [transfer('a', 300000), transfer('b', 200000)])).toMatchObject({
      selectedPaise: 500000, differencePaise: 0, message: 'Selected ₹5,000.00 of ₹5,000.00: matches the line.',
    });
    expect(matchTotals(CREDIT, [transfer('a', 600000)]).message).toMatch(/short by ₹1,000\.00/);
    expect(matchTotals(DEBIT, [transfer('a', 40000)]).message).toMatch(/in excess by ₹600\.00/);
  });
});
