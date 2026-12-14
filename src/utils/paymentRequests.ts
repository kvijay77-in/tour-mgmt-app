/**
 * Payment requests and reminders: the create form, the grouped list and who can
 * be reminded. See docs/design/payments.md § Requests and reminders.
 */

import { EventDefinition, ParticipantScope, TourStatus } from '../types/models';
import type { CreatePaymentRequestsRequest, PaymentOrder, PaymentParticipant } from '../types/payments';
import { toLocalDateString } from './dates';
import { formatPaise, rupeesToPaise } from './money';
import { activityPrice } from './offlinePayment';

export const MAX_PARTICIPANTS = 200;
export const MAX_TITLE_LENGTH = 100;
export const MAX_NOTES_LENGTH = 500;
const MIN_AMOUNT_PAISE = 100;
/** Most order IDs one reminder call takes. */
const MAX_REMINDER_ORDERS = 1000;

export function allowsPaymentRequests(status: TourStatus | undefined): boolean {
  return status === TourStatus.OPEN || status === TourStatus.ACTIVE || status === TourStatus.COMPLETED;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface RequestParticipant extends PaymentParticipant {
  name: string;
}

export function participantKey(participant: PaymentParticipant): string {
  return `${participant.participantType}|${participant.participantId}`;
}

/** Of one type, matching the name or ID, in ID order (R2 before R10). */
export function filterParticipants(
  participants: readonly RequestParticipant[],
  type: ParticipantScope,
  search: string,
): RequestParticipant[] {
  const text = search.trim().toLowerCase();
  return participants
    .filter((item) => item.participantType === type
      && (!text || item.name.toLowerCase().includes(text) || item.participantId.toLowerCase().includes(text)))
    .sort((a, b) => a.participantId.localeCompare(b.participantId, undefined, { numeric: true }));
}

export interface PaymentRequestDraft {
  title: string;
  amount: string;
  /** YYYY-MM-DD; payable until the end of that day */
  expiresOn: string;
  notes: string;
}

export const EMPTY_REQUEST_DRAFT: PaymentRequestDraft = { title: '', amount: '', expiresOn: '', notes: '' };

export type PaymentRequestErrors = Partial<Record<keyof PaymentRequestDraft | 'participants', string>>;

/** The last second of a device-local date, as UTC; null when it is not a date. */
export function expiresAtFor(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!match) return null;
  const end = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59);
  if (toLocalDateString(end) !== date.trim()) return null;
  return end.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** @param maxAmountPaise from the settings; unchecked here when unknown */
export function validatePaymentRequest(
  draft: PaymentRequestDraft,
  participantCount: number,
  maxAmountPaise: number | null,
  now: Date = new Date(),
): PaymentRequestErrors {
  const errors: PaymentRequestErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = 'Required';
  else if (title.length > MAX_TITLE_LENGTH) errors.title = `At most ${MAX_TITLE_LENGTH} characters`;

  const amount = rupeesToPaise(draft.amount);
  if (amount === null) errors.amount = 'Enter rupees, with at most two decimals';
  else if (amount < MIN_AMOUNT_PAISE) errors.amount = `At least ${formatPaise(MIN_AMOUNT_PAISE)}`;
  else if (maxAmountPaise !== null && amount > maxAmountPaise) errors.amount = `At most ${formatPaise(maxAmountPaise)}`;

  const expiresAt = expiresAtFor(draft.expiresOn);
  if (!expiresAt) errors.expiresOn = 'Use YYYY-MM-DD';
  else if (new Date(expiresAt) <= now) errors.expiresOn = 'Must be today or later';

  if (draft.notes.trim().length > MAX_NOTES_LENGTH) errors.notes = `At most ${MAX_NOTES_LENGTH} characters`;
  if (participantCount === 0) errors.participants = 'Select at least one participant';
  else if (participantCount > MAX_PARTICIPANTS) errors.participants = `Select at most ${MAX_PARTICIPANTS}`;
  return errors;
}

/** Only for a draft that passed validation. */
export function buildPaymentRequest(
  draft: PaymentRequestDraft,
  participants: readonly PaymentParticipant[],
): CreatePaymentRequestsRequest {
  const notes = draft.notes.trim();
  return {
    participants: participants.map(({ participantType, participantId }) => ({ participantType, participantId })),
    title: draft.title.trim(),
    amountPaise: rupeesToPaise(draft.amount)!,
    expiresAt: expiresAtFor(draft.expiresOn)!,
    ...(notes ? { notes } : null),
  };
}

// ---------------------------------------------------------------------------
// List and reminders
// ---------------------------------------------------------------------------

export interface RequestGroup {
  title: string;
  orders: PaymentOrder[];
  paidCount: number;
}

/** Orders under their request title, keeping the newest-first order given. */
export function groupRequests(orders: readonly PaymentOrder[]): RequestGroup[] {
  const groups = new Map<string, RequestGroup>();
  for (const order of orders) {
    const group = groups.get(order.title) ?? { title: order.title, orders: [], paidCount: 0 };
    group.orders.push(order);
    if (order.status === 'PAID') group.paidCount += 1;
    groups.set(order.title, group);
  }
  return [...groups.values()];
}

/** Open, unexpired requests: the ones a reminder reaches. */
export function remindableOrderIds(orders: readonly PaymentOrder[], now: Date = new Date()): string[] {
  return orders
    .filter((order) => order.status === 'OPEN' && (!order.expiresAt || new Date(order.expiresAt) > now))
    .map((order) => order.orderId)
    .slice(0, MAX_REMINDER_ORDERS);
}

export interface PricedActivity {
  eventId: string;
  activityId: string;
  label: string;
  amountPaise: number;
}

/** Activities people pay for, for the reminder about unpaid activities. */
export function pricedActivities(events: readonly EventDefinition[]): PricedActivity[] {
  return [...events]
    .sort((a, b) => a.eventName.localeCompare(b.eventName))
    .flatMap((event) => [...event.activities]
      .sort((a, b) => a.sequenceNo - b.sequenceNo)
      .flatMap((activity): PricedActivity[] => {
        const amountPaise = activity.enabled ? activityPrice(activity) : null;
        return amountPaise === null
          ? []
          : [{ eventId: event.eventId, activityId: activity.activityId, label: `${event.eventName} · ${activity.name}`, amountPaise }];
      }));
}

export function reminderMessage({ recipients, truncated }: { recipients: number; truncated: boolean }): string {
  if (recipients === 0) return 'Nobody has a payment due, so no reminder was sent.';
  const sent = `Reminder sent to ${recipients} participant${recipients === 1 ? '' : 's'}.`;
  return truncated ? `${sent} Only the first ${recipients} could be reminded.` : sent;
}
