/**
 * Recording cash and bank-transfer payments: what can be paid for, the form and
 * the request. The backend checks every rule again.
 * See docs/design/payments.md § Offline payments.
 */

import {
  Applicant,
  EventActivity,
  EventDefinition,
  EventOccurrence,
  OccurrenceStatus,
  ParticipantScope,
} from '../types/models';
import type { OfflinePaymentMethod, PaymentOrder, RecordOfflinePaymentRequest } from '../types/payments';
import type { ApplicantEventContext } from './applicantActions';
import { eligibleStatusesFor } from './applicantStatus';
import { ActivityStepStatus, findActivityOverride, getEffectiveActivityEnabled } from './eventActivity';
import { isApplicantEvent } from './eventEffects';
import type { PaymentsAccess } from './paymentVisibility';

export const MAX_REFERENCE_LENGTH = 100;

/** What is being paid: an activity of a participant, or a payment request. */
export interface OfflinePaymentTarget {
  title: string;
  participantId: string;
  participantName?: string | null;
  /** Fixed by the activity or the request; never typed */
  amountPaise: number;
  subject:
    | { orderId: string }
    | {
      eventId: string;
      occurrenceId: string;
      activityId: string;
      participantType: ParticipantScope;
      participantId: string;
    };
}

export interface OfflinePaymentDraft {
  method: OfflinePaymentMethod;
  reference: string;
  paidOn: string;
}

export type OfflinePaymentErrors = Partial<Record<'reference' | 'paidOn', string>>;

function isDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(date.getTime())
    && date.toISOString().slice(0, 10) === value;
}

/** @param today UTC date, because the backend rejects a later one */
export function validateOfflinePayment(draft: OfflinePaymentDraft, today: string): OfflinePaymentErrors {
  const errors: OfflinePaymentErrors = {};
  const reference = draft.reference.trim();
  if (!reference) errors.reference = 'Required';
  else if (reference.length > MAX_REFERENCE_LENGTH) errors.reference = `At most ${MAX_REFERENCE_LENGTH} characters`;
  const paidOn = draft.paidOn.trim();
  if (!isDate(paidOn)) errors.paidOn = 'Use YYYY-MM-DD';
  else if (paidOn > today) errors.paidOn = `Cannot be after ${today}`;
  return errors;
}

export function buildOfflinePaymentRequest(
  target: OfflinePaymentTarget,
  draft: OfflinePaymentDraft,
): RecordOfflinePaymentRequest {
  return {
    ...target.subject,
    method: draft.method,
    reference: draft.reference.trim(),
    paidOn: draft.paidOn.trim(),
  };
}

/** The price of an activity that is paid for, or null. */
export function activityPrice(activity: Pick<EventActivity, 'payment'> | undefined): number | null {
  const payment = activity?.payment;
  return payment?.enabled && payment.amountPaise ? payment.amountPaise : null;
}

export interface ApplicantPayable {
  eventId: string;
  occurrenceId: string;
  activityId: string;
  name: string;
  amountPaise: number;
}

/**
 * The fee and add-ons staff can record for an applicant: priced activities of
 * the active occurrences whose eligible statuses include the applicant's. The
 * activity window does not apply to staff.
 */
export function applicantPayables(
  contexts: readonly ApplicantEventContext[],
  applicant: Pick<Applicant, 'status'>,
): ApplicantPayable[] {
  return contexts
    .filter(({ event, occurrence }) => isApplicantEvent(event) && occurrence.status === OccurrenceStatus.ACTIVE)
    .flatMap(({ event, occurrence }) => [...event.activities]
      .sort((a, b) => a.sequenceNo - b.sequenceNo)
      .flatMap((activity): ApplicantPayable[] => {
        const amountPaise = activityPrice(activity);
        if (amountPaise === null
          || !getEffectiveActivityEnabled(activity, findActivityOverride(occurrence, activity.activityId))
          || !eligibleStatusesFor(activity).includes(applicant.status)) return [];
        return [{
          eventId: event.eventId,
          occurrenceId: occurrence.occurrenceId,
          activityId: activity.activityId,
          name: activity.name,
          amountPaise,
        }];
      }));
}

/** A tour rider's priced activity that has no record yet, on an active occurrence. */
export function canRecordRiderPayment(
  event: EventDefinition,
  occurrence: Pick<EventOccurrence, 'status'> | null | undefined,
  activityId: string,
  stepStatus: ActivityStepStatus,
): boolean {
  return !isApplicantEvent(event)
    && occurrence?.status === OccurrenceStatus.ACTIVE
    && stepStatus === 'PENDING'
    && activityPrice(event.activities.find((activity) => activity.activityId === activityId)) !== null;
}

/** An unpaid, unexpired request, also while an online attempt is open. */
export function canRecordRequestPayment(
  order: Pick<PaymentOrder, 'purpose' | 'status' | 'expiresAt'>,
  access: Pick<PaymentsAccess, 'manage'>,
  now: Date = new Date(),
): boolean {
  return access.manage
    && order.purpose === 'REQUEST'
    && (order.status === 'OPEN' || order.status === 'IN_PROGRESS')
    && (!order.expiresAt || new Date(order.expiresAt) > now);
}
