/**
 * How payments are shown: status labels, flags, timeline lines, order filters
 * and dashboard grouping. Values the app does not know are shown as they are.
 * See docs/design/payments.md § Dashboard and orders.
 */

import type {
  PaymentAttemptStatus,
  PaymentChannel,
  PaymentDisplayStatus,
  PaymentFlag,
  PaymentOrder,
  PaymentOrderDetail,
  PaymentOrderFilters,
  PaymentOrderStatus,
  PaymentPurpose,
  PaymentSummary,
  PaymentTimelineEntry,
  PaymentTotals,
  RefundMode,
  RefundStatus,
} from '../types/payments';
import type { ParticipantScope } from '../types/models';
import { toLocalDateString } from './dates';
import { formatPaise } from './money';
import type { PaymentsAccess } from './paymentVisibility';

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const ORDER_STATUS_LABELS: Record<PaymentDisplayStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  PAID: 'Paid',
  PARTLY_REFUNDED: 'Partly refunded',
  REFUNDED: 'Refunded',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
  REVERSED: 'Reversed',
};

/** Stored statuses, which the order list filters by. */
export const ORDER_STATUS_FILTERS: readonly PaymentOrderStatus[] = [
  'OPEN', 'IN_PROGRESS', 'PAID', 'EXPIRED', 'CANCELLED', 'REVERSED',
];

export const PURPOSE_LABELS: Record<PaymentPurpose, string> = {
  ACTIVITY: 'Activity',
  REQUEST: 'Request',
};

export const PARTICIPANT_TYPE_LABELS: Record<ParticipantScope, string> = {
  TOUR_RIDER: 'Tour rider',
  APPLICANT: 'Applicant',
};

export const FLAG_LABELS: Record<PaymentFlag, string> = {
  LATE_COMPLETION: 'Paid late',
  DUPLICATE: 'Duplicate payment',
  OVERPAID: 'Overpaid',
};

export const CHANNEL_LABELS: Record<PaymentChannel, string> = {
  UPI_INTENT: 'UPI',
  OFFLINE: 'Offline',
};

export const ATTEMPT_STATUS_LABELS: Record<PaymentAttemptStatus, string> = {
  INITIATED: 'Started',
  PENDING: 'Pending',
  SUCCESS: 'Successful',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
  UNKNOWN: 'Unknown',
  REVERSED: 'Reversed',
};

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  REQUESTED: 'Requested',
  PENDING: 'Pending',
  SUCCESS: 'Successful',
  FAILED: 'Failed',
};

export const REFUND_MODE_LABELS: Record<RefundMode, string> = {
  GATEWAY: 'Through the gateway',
  OUTSIDE_GATEWAY: 'Outside the gateway',
};

/** Offline methods, attempt failure codes and reversal values. */
const CODE_LABELS: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  USER_CANCELLED: 'Cancelled by the payer',
  DECLINED: 'Declined',
  INSUFFICIENT_FUNDS: 'Insufficient funds',
  TIMEOUT: 'Timed out',
  RISK_REJECTED: 'Rejected by risk checks',
  GATEWAY_ERROR: 'Gateway error',
  UNKNOWN: 'Unknown',
  REVERSAL: 'Reversal',
  DISPUTE: 'Dispute',
  OPEN: 'Open',
  WON: 'Won',
  LOST: 'Lost',
  REVERSED: 'Reversed',
};

const TIMELINE_LABELS: Record<string, string> = {
  ORDER_CREATED: 'Order created',
  ATTEMPT_CREATED: 'Payment started',
  ATTEMPT_PENDING: 'Payment pending',
  ATTEMPT_FAILED: 'Payment failed',
  ATTEMPT_EXPIRED: 'Payment attempt expired',
  ATTEMPT_RELEASED: 'Payment attempt released',
  ATTEMPT_UNKNOWN: 'Payment result unknown',
  ORDER_EXPIRED: 'Order expired',
  PAYMENT_SUCCEEDED: 'Payment received',
  REQUEST_CANCELLED: 'Request cancelled',
  REFUND_REQUESTED: 'Refund requested',
  REFUND_PENDING: 'Refund pending',
  REFUND_SUCCEEDED: 'Refund successful',
  REFUND_FAILED: 'Refund failed',
  REVERSAL_RECORDED: 'Reversal recorded',
};

/** The label of a value, or the value itself when the backend added a new one. */
export function labelFor(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value;
}

export function codeLabel(code: string): string {
  return labelFor(CODE_LABELS, code);
}

export type PaymentTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS_TONES: Record<PaymentDisplayStatus, PaymentTone> = {
  OPEN: 'info',
  IN_PROGRESS: 'warning',
  PAID: 'success',
  PARTLY_REFUNDED: 'warning',
  REFUNDED: 'neutral',
  EXPIRED: 'neutral',
  CANCELLED: 'neutral',
  REVERSED: 'danger',
};

export function statusTone(status: PaymentDisplayStatus): PaymentTone {
  return STATUS_TONES[status] ?? 'neutral';
}

export function paymentBadge(status: PaymentDisplayStatus): { label: string; tone: PaymentTone } {
  return { label: labelFor(ORDER_STATUS_LABELS, status), tone: statusTone(status) };
}

/**
 * The status shown for a participant. Returning a duplicate payment makes the
 * order partly refunded although the price is still covered: that is Paid.
 */
export function participantPaymentStatus(
  order: Pick<PaymentOrder, 'displayStatus' | 'amountPaise' | 'paidPaise' | 'refundedPaise'>,
): PaymentDisplayStatus {
  const covered = order.paidPaise - order.refundedPaise >= order.amountPaise;
  return order.displayStatus === 'PARTLY_REFUNDED' && covered ? 'PAID' : order.displayStatus;
}

/**
 * The status of a payment record. The record shows the activity was paid for, so
 * only money taken back changes it; an order read before the payment does not.
 */
export function recordPaymentStatus(
  order: Parameters<typeof participantPaymentStatus>[0],
): PaymentDisplayStatus {
  const status = participantPaymentStatus(order);
  return status === 'PARTLY_REFUNDED' || status === 'REFUNDED' || status === 'REVERSED' ? status : 'PAID';
}

/** Device-local "YYYY-MM-DD HH:mm" of an ISO time. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const time = [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':');
  return `${toLocalDateString(date)} ${time}`;
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export interface TimelineLine {
  key: string;
  title: string;
  when: string;
  actor: string;
  /** Order status change, when the entry made one */
  change: string | null;
  details: string[];
}

/** Name of an app user by sub, or null when not known. */
export type StaffNameLookup = (sub: string) => string | null;

export function actorLabel(
  actor: string,
  order: Pick<PaymentOrder, 'profileId' | 'participantName'>,
  staffName: StaffNameLookup,
): string {
  if (actor === 'SYSTEM') return 'System';
  if (actor === 'GATEWAY') return 'Gateway';
  if (order.profileId && actor === order.profileId) return order.participantName || 'Participant';
  return staffName(actor) ?? actor;
}

function timelineDetails(entry: PaymentTimelineEntry, order: PaymentOrderDetail): string[] {
  const details = entry.details ?? {};
  const lines: string[] = [];
  const refund = order.refunds.find((item) => item.refundId === details.refundId);
  if (refund) lines.push(`Refund of ${formatPaise(refund.amountPaise)}`);
  const attempt = order.attempts.find((item) => item.attemptId === details.attemptId);
  if (attempt) {
    const reference = attempt.utr ?? attempt.offlineReference;
    const channel = attempt.offlineMethod
      ? codeLabel(attempt.offlineMethod)
      : labelFor(CHANNEL_LABELS, attempt.channel);
    lines.push(reference ? `${channel}, reference ${reference}` : channel);
  }
  for (const [key, value] of Object.entries(details)) {
    // Internal IDs mean nothing to people; the amounts and references above stand for them.
    if (/Id$/.test(key) || (typeof value !== 'string' && typeof value !== 'number')) continue;
    lines.push(key.endsWith('Paise')
      ? `amount: ${formatPaise(Number(value))}`
      : `${key}: ${codeLabel(String(value))}`);
  }
  return lines;
}

/** Timeline entries, oldest first as the backend sends them. */
export function formatTimeline(order: PaymentOrderDetail, staffName: StaffNameLookup): TimelineLine[] {
  return order.timeline.map((entry, index) => ({
    key: `${entry.at}-${index}`,
    title: labelFor(TIMELINE_LABELS, entry.type),
    when: formatDateTime(entry.at),
    actor: actorLabel(entry.actor, order, staffName),
    change: entry.to && entry.to !== entry.from
      ? [entry.from, entry.to]
        .filter((status): status is string => Boolean(status))
        .map((status) => labelFor(ORDER_STATUS_LABELS, status))
        .join(' → ')
      : null,
    details: timelineDetails(entry, order),
  }));
}

// ---------------------------------------------------------------------------
// Order filters
// ---------------------------------------------------------------------------

export interface OrderFilterDraft {
  status: PaymentOrderStatus | '';
  purpose: PaymentPurpose | '';
  eventId: string;
  activityId: string;
  participantId: string;
  from: string;
  to: string;
  q: string;
}

export const EMPTY_ORDER_FILTERS: OrderFilterDraft = {
  status: '',
  purpose: '',
  eventId: '',
  activityId: '',
  participantId: '',
  from: '',
  to: '',
  q: '',
};

export const MAX_SEARCH_LENGTH = 100;

export type OrderFilterErrors = Partial<Record<'from' | 'to', string>>;

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return toLocalDateString(new Date(year, month - 1, day)) === value;
}

/** Query filters from the form: trimmed, without unset values. */
export function buildOrderFilters(
  draft: OrderFilterDraft,
): { filters: PaymentOrderFilters; errors: OrderFilterErrors } {
  const from = draft.from.trim();
  const to = draft.to.trim();
  const errors: OrderFilterErrors = {};
  if (from && !isCalendarDate(from)) errors.from = 'Use YYYY-MM-DD';
  if (to && !isCalendarDate(to)) errors.to = 'Use YYYY-MM-DD';
  if (from && to && !errors.from && !errors.to && from > to) errors.to = 'Must not be before the start date';

  const filters: PaymentOrderFilters = {};
  if (draft.status) filters.status = draft.status;
  if (draft.purpose) filters.purpose = draft.purpose;
  if (draft.eventId) filters.eventId = draft.eventId;
  if (draft.activityId) filters.activityId = draft.activityId;
  if (draft.participantId.trim()) filters.participantId = draft.participantId.trim();
  if (from) filters.from = from;
  if (to) filters.to = to;
  if (draft.q.trim()) filters.q = draft.q.trim().slice(0, MAX_SEARCH_LENGTH);
  return { filters, errors };
}

/** Adds the next page, replacing orders that moved between pages. */
export function mergeOrderPages(current: PaymentOrder[], next: PaymentOrder[]): PaymentOrder[] {
  const ids = new Set(next.map((order) => order.orderId));
  return [...current.filter((order) => !ids.has(order.orderId)), ...next];
}

export function ordersExportFileName(tourId: string, today: string = toLocalDateString()): string {
  return `payment-orders-${tourId.replace(/[^A-Za-z0-9_-]/g, '_')}-${today}.csv`;
}

// ---------------------------------------------------------------------------
// Dashboard grouping
// ---------------------------------------------------------------------------

export type SummaryActivity = PaymentSummary['byActivity'][number];

export interface SummaryEvent extends PaymentTotals {
  eventId: string;
  eventName: string;
  activities: SummaryActivity[];
}

const TOTAL_KEYS: readonly (keyof PaymentTotals)[] = [
  'collectedPaise', 'pendingPaise', 'failedPaise', 'refundedPaise', 'netPaise',
];

/** Activity rows under their event, with the event's totals; sorted by name. */
export function groupByEvent(
  rows: SummaryActivity[],
  eventNames: ReadonlyMap<string, string>,
): SummaryEvent[] {
  const events = new Map<string, SummaryEvent>();
  for (const row of rows) {
    let event = events.get(row.eventId);
    if (!event) {
      event = {
        eventId: row.eventId,
        eventName: eventNames.get(row.eventId) ?? row.eventId,
        activities: [],
        collectedPaise: 0,
        pendingPaise: 0,
        failedPaise: 0,
        refundedPaise: 0,
        netPaise: 0,
      };
      events.set(row.eventId, event);
    }
    event.activities.push(row);
    for (const key of TOTAL_KEYS) event[key] += row[key];
  }
  return [...events.values()].sort((a, b) => a.eventName.localeCompare(b.eventName));
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Only an unpaid, not-in-progress request can be cancelled, also while payments are off. */
export function canCancelRequest(
  order: Pick<PaymentOrder, 'purpose' | 'status'>,
  access: Pick<PaymentsAccess, 'manage'>,
): boolean {
  return access.manage && order.purpose === 'REQUEST' && order.status === 'OPEN';
}
