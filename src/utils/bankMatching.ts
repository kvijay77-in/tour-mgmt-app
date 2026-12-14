/**
 * Matching bank statement lines: what a line can be matched to, the candidates of
 * a manual match, their total against the line amount and the actions a line
 * allows. The backend applies every rule again.
 * See docs/design/payments.md § Reconciliation.
 */

import type {
  BankLine,
  BankMatchTarget,
  PaymentOrder,
  PaymentOrderDetail,
  Settlement,
} from '../types/payments';
import { formatPaise } from './money';

export type BankTargetType = BankMatchTarget['type'];

export const MAX_MATCH_TARGETS = 50;
export const MAX_IGNORE_REASON_LENGTH = 500;

export const TARGET_TYPE_LABELS: Record<BankTargetType, string> = {
  SETTLEMENT: 'Settlement',
  OFFLINE_ATTEMPT: 'Offline bank transfer',
  REFUND: 'Outside-gateway refund',
};

type LineAmounts = Pick<BankLine, 'creditPaise' | 'debitPaise'>;

export function isCredit(line: LineAmounts): boolean {
  return line.creditPaise > 0;
}

export function lineAmountPaise(line: LineAmounts): number {
  return line.creditPaise || line.debitPaise;
}

/** A credit is money received; a debit matches only a refund paid out. */
export function allowedTargetTypes(line: LineAmounts): BankTargetType[] {
  return isCredit(line) ? ['SETTLEMENT', 'OFFLINE_ATTEMPT'] : ['REFUND'];
}

export function canMatch(line: Pick<BankLine, 'matchStatus'>): boolean {
  return line.matchStatus === 'UNMATCHED' || line.matchStatus === 'SUGGESTED';
}

/** An ignored line is unmatched again the same way. */
export function canUnmatch(line: Pick<BankLine, 'matchStatus'>): boolean {
  return line.matchStatus === 'MATCHED' || line.matchStatus === 'MANUAL' || line.matchStatus === 'IGNORED';
}

export const canIgnore = canMatch;

export function validateIgnoreReason(reason: string): string | null {
  const text = reason.trim();
  if (!text) return 'Required';
  return text.length > MAX_IGNORE_REASON_LENGTH ? `At most ${MAX_IGNORE_REASON_LENGTH} characters` : null;
}

export function targetKey(target: Pick<BankMatchTarget, 'type' | 'id'>): string {
  return `${target.type}:${target.id}`;
}

export interface MatchCandidate {
  target: BankMatchTarget;
  amountPaise: number;
  title: string;
  detail: string;
}

export function settlementCandidate(settlement: Settlement): MatchCandidate {
  return {
    target: { type: 'SETTLEMENT', id: settlement.settlementId },
    amountPaise: settlement.netPaise,
    title: `Settlement ${settlement.providerRef}`,
    detail: [settlement.date, settlement.utr ? `UTR ${settlement.utr}` : ''].filter(Boolean).join(' · '),
  };
}

/** Settlements no bank line has. */
export function settlementCandidates(settlements: Settlement[]): MatchCandidate[] {
  return settlements.filter((item) => item.bankMatchStatus !== 'MATCHED').map(settlementCandidate);
}

function participant(order: PaymentOrder): string {
  return `${order.participantName || 'Unknown'} (${order.participantId})`;
}

/**
 * Bank transfers recorded by staff, or refunds made outside the gateway, among
 * the given orders. Those another line already has are refused by the backend.
 */
export function orderCandidates(orders: PaymentOrder[], type: 'OFFLINE_ATTEMPT' | 'REFUND'): MatchCandidate[] {
  return orders.flatMap((order): MatchCandidate[] => {
    const ids = { tourId: order.tourId, orderId: order.orderId };
    if (type === 'OFFLINE_ATTEMPT') {
      const attempt = order.latestAttempt;
      if (!attempt || attempt.offlineMethod !== 'BANK_TRANSFER' || attempt.status !== 'SUCCESS') return [];
      return [{
        target: { type, id: attempt.attemptId, ...ids },
        amountPaise: order.amountPaise,
        title: participant(order),
        detail: [order.title, attempt.offlineReference ? `Ref ${attempt.offlineReference}` : '', attempt.paidOn]
          .filter(Boolean).join(' · '),
      }];
    }
    return order.refunds
      .filter((refund) => refund.mode === 'OUTSIDE_GATEWAY' && refund.status === 'SUCCESS')
      .map((refund) => ({
        target: { type, id: refund.refundId, ...ids },
        amountPaise: refund.amountPaise,
        title: participant(order),
        detail: `${order.title} · refunded ${refund.createdAt.slice(0, 10)}`,
      }));
  });
}

/** One target from its order, to describe a suggestion or an existing match. */
export function describeOrderTarget(
  order: PaymentOrderDetail,
  target: Extract<BankMatchTarget, { tourId: string }>,
): MatchCandidate | null {
  if (target.type === 'OFFLINE_ATTEMPT') {
    const attempt = order.attempts.find((item) => item.attemptId === target.id);
    if (!attempt) return null;
    return orderCandidates([{ ...order, latestAttempt: attempt }], target.type)[0] ?? null;
  }
  return orderCandidates([order], target.type).find((item) => item.target.id === target.id) ?? null;
}

/** Several offline payments may make up one line; every other match is one to one. */
export function toggleSelection(selected: MatchCandidate[], candidate: MatchCandidate): MatchCandidate[] {
  const key = targetKey(candidate.target);
  if (selected.some((item) => targetKey(item.target) === key)) {
    return selected.filter((item) => targetKey(item.target) !== key);
  }
  if (candidate.target.type !== 'OFFLINE_ATTEMPT') return [candidate];
  const transfers = selected.filter((item) => item.target.type === 'OFFLINE_ATTEMPT');
  return transfers.length < MAX_MATCH_TARGETS ? [...transfers, candidate] : transfers;
}

export interface MatchTotals {
  selectedPaise: number;
  /** Line amount less the selected total: negative is short, positive excess */
  differencePaise: number;
  message: string;
}

/** A difference is allowed; the report shows it as short or excess. */
export function matchTotals(line: LineAmounts, selected: Pick<MatchCandidate, 'amountPaise'>[]): MatchTotals {
  const amount = lineAmountPaise(line);
  const selectedPaise = selected.reduce((total, item) => total + item.amountPaise, 0);
  const differencePaise = amount - selectedPaise;
  const difference = differencePaise === 0
    ? 'matches the line'
    : `the line is ${differencePaise < 0 ? 'short by' : 'in excess by'} ${formatPaise(Math.abs(differencePaise))}`;
  return {
    selectedPaise,
    differencePaise,
    message: `Selected ${formatPaise(selectedPaise)} of ${formatPaise(amount)}: ${difference}.`,
  };
}
