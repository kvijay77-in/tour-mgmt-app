/**
 * The tour fee and add-ons of an applicant with their payment status, from the
 * payment orders and what can still be paid.
 * See docs/design/payments.md § Existing screens.
 */

import type { PaymentOrder } from '../types/payments';
import type { EventDefinition } from '../types/models';
import { formatPaise } from './money';
import type { ApplicantPayable } from './offlinePayment';
import { participantPaymentStatus, paymentBadge, PaymentTone } from './paymentPresentation';

export interface ApplicantPaymentLine {
  key: string;
  name: string;
  amountPaise: number;
  /** null when nothing has been ordered */
  order: PaymentOrder | null;
  /** Set while an offline payment can still be recorded */
  payable: ApplicantPayable | null;
}

/** Activity orders of applicants by pre-registration ID, which the order keeps. */
export function ordersByApplicant(orders: readonly PaymentOrder[]): Map<string, PaymentOrder[]> {
  const result = new Map<string, PaymentOrder[]>();
  orders
    .filter((order) => order.purpose === 'ACTIVITY' && order.participantType === 'APPLICANT')
    .forEach((order) => {
      const list = result.get(order.participantId);
      if (list) list.push(order);
      else result.set(order.participantId, [order]);
    });
  return result;
}

/** Activity names by `eventId|activityId`. */
export function activityNames(events: readonly EventDefinition[]): Map<string, string> {
  return new Map(events.flatMap((event) => event.activities
    .map((activity): [string, string] => [`${event.eventId}|${activity.activityId}`, activity.name])));
}

/**
 * One line per order (oldest first), then one per payable without an order. An
 * order that is paid, expired, cancelled or reversed cannot be paid again.
 * @param orders null when the payment status could not be loaded
 */
export function applicantPaymentLines(
  orders: readonly PaymentOrder[] | null,
  payables: readonly ApplicantPayable[],
  names: ReadonlyMap<string, string>,
): ApplicantPaymentLine[] {
  const unordered = new Map(payables.map((item) => [`${item.occurrenceId}|${item.activityId}`, item]));
  const lines = [...(orders ?? [])]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((order): ApplicantPaymentLine => {
      const activityKey = `${order.occurrenceId}|${order.activityId}`;
      const payable = unordered.get(activityKey) ?? null;
      unordered.delete(activityKey);
      return {
        key: order.orderId,
        name: names.get(`${order.eventId}|${order.activityId}`) ?? order.title,
        amountPaise: order.amountPaise,
        order,
        payable: order.status === 'OPEN' || order.status === 'IN_PROGRESS' ? payable : null,
      };
    });
  unordered.forEach((payable, key) => lines.push({
    key,
    name: payable.name,
    amountPaise: payable.amountPaise,
    order: null,
    payable,
  }));
  return lines;
}

/** Badge of a line, or null when its status is not known. */
export function paymentLineStatus(
  line: Pick<ApplicantPaymentLine, 'order'>,
  statusKnown: boolean,
): { label: string; tone: PaymentTone } | null {
  if (line.order) return paymentBadge(participantPaymentStatus(line.order));
  return statusKnown ? { label: 'Not paid', tone: 'neutral' } : null;
}

/** e.g. "Tour fee, ₹25,000.00: Paid", read out for a badge. */
export function paymentLineDescription(line: ApplicantPaymentLine, statusLabel: string): string {
  return `${line.name}, ${formatPaise(line.amountPaise)}: ${statusLabel}`;
}
