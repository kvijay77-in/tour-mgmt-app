/**
 * Which staff actions the Applicants screen offers, taken from the activity
 * configuration of the tour's applicant events. The server stays authoritative
 * (it also checks prerequisites). See docs/design/events.md.
 */

import type {
  Applicant,
  ApplicantStatus,
  EventActivity,
  EventDefinition,
  EventOccurrence,
  InputValue,
} from '../types/models';
import { ApplicantStatus as Status, OccurrenceStatus } from '../types/models';
import { canTransition, eligibleStatusesFor } from './applicantStatus';
import { findActivityOverride, getEffectiveActivityEnabled } from './eventActivity';
import { effectOf, isApplicantEvent, isPaymentActivity } from './eventEffects';
import { activityWindow, isWithinWindow, occurrenceWindow } from './eventWindows';

export type ApplicantActionKind = 'decision' | 'withdraw' | 'allocate';

export interface ApplicantAction {
  key: string;
  kind: ApplicantActionKind;
  label: string;
  eventId: string;
  occurrenceId: string;
  activityId: string;
  /** Decision option value, decisions only */
  decision?: string;
  targetStatus: ApplicantStatus;
  eligibleStatuses: readonly ApplicantStatus[];
}

export interface ApplicantEventContext {
  event: EventDefinition;
  /** The ACTIVE occurrence records are written to */
  occurrence: EventOccurrence;
}

/** The ACTIVE occurrence to record in; one whose window covers today is preferred. */
export function pickActiveOccurrence(
  occurrences: readonly EventOccurrence[],
  today: string,
): EventOccurrence | null {
  const active = occurrences.filter((item) => item.status === OccurrenceStatus.ACTIVE);
  return active.find((item) => isWithinWindow(today, occurrenceWindow(item))) ?? active[0] ?? null;
}

/** @param today UTC date, because the backend compares record timestamps with it */
export function buildApplicantActions(
  contexts: readonly ApplicantEventContext[],
  today: string,
  canManage: boolean,
): ApplicantAction[] {
  if (!canManage) return [];
  const actions: ApplicantAction[] = [];
  contexts
    .filter((context) => isApplicantEvent(context.event) && context.occurrence.status === OccurrenceStatus.ACTIVE)
    .forEach(({ event, occurrence }) => {
      [...event.activities]
        .sort((a, b) => a.sequenceNo - b.sequenceNo)
        .forEach((activity) => {
          const override = findActivityOverride(occurrence, activity.activityId);
          if (!getEffectiveActivityEnabled(activity, override)) return;
          // Completed by paying: staff use Record offline payment instead.
          if (isPaymentActivity(activity)) return;
          if (!isWithinWindow(today, activityWindow(occurrence, activity, override))) return;

          const base = {
            eventId: event.eventId,
            occurrenceId: occurrence.occurrenceId,
            activityId: activity.activityId,
            eligibleStatuses: eligibleStatusesFor(activity),
          };
          const key = `${event.eventId}|${activity.activityId}`;
          const effect = effectOf(activity);
          if (effect === 'SET_STATUS') {
            activity.decisionOptions?.forEach((option) => actions.push({
              ...base,
              key: `${key}|${option.value}`,
              kind: 'decision',
              label: option.label,
              decision: option.value,
              targetStatus: option.targetStatus,
            }));
          } else if (effect === 'ALLOCATE_RIDER_ID') {
            actions.push({ ...base, key, kind: 'allocate', label: activity.name, targetStatus: Status.REGISTERED });
          } else if (effect === 'WITHDRAW_PARTICIPANT') {
            actions.push({ ...base, key, kind: 'withdraw', label: activity.name, targetStatus: Status.WITHDRAWN });
          }
        });
    });
  return actions;
}

/**
 * Activities applicants can be reminded about on an occurrence. Nobody who has
 * already applied needs reminding to pre-register.
 */
export function reminderActivities(
  event: EventDefinition,
  occurrence: EventOccurrence,
): EventActivity[] {
  return event.activities
    .filter((activity) => effectOf(activity) !== 'CREATE_PARTICIPANT'
      && getEffectiveActivityEnabled(activity, findActivityOverride(occurrence, activity.activityId)))
    .sort((a, b) => a.sequenceNo - b.sequenceNo);
}

export function canApply(action: ApplicantAction, applicant: Pick<Applicant, 'status'>): boolean {
  return action.eligibleStatuses.includes(applicant.status)
    && canTransition(applicant.status, action.targetStatus);
}

/** Numeric part of a pre-registration ID, for ordering. */
export function participantNumber(preRegistrationId: string): number {
  const digits = preRegistrationId.replace(/\D/g, '');
  return digits ? Number.parseInt(digits, 10) : 0;
}

/**
 * The applicants an action applies to, in pre-registration order so that bulk
 * allocation gives Rider IDs in application order.
 */
export function targetsFor(action: ApplicantAction, applicants: readonly Applicant[]): Applicant[] {
  return applicants
    .filter((applicant) => canApply(action, applicant))
    .sort((a, b) => participantNumber(a.preRegistrationId) - participantNumber(b.preRegistrationId));
}

export function filterApplicants(
  applicants: readonly Applicant[],
  status: ApplicantStatus | null,
  search: string,
): Applicant[] {
  const text = search.trim().toLowerCase();
  return applicants.filter((applicant) => (!status || applicant.status === status)
    && (!text || [applicant.name, applicant.preRegistrationId, applicant.riderId]
      .some((value) => value?.toLowerCase().includes(text))));
}

export interface ApplicantInputLine {
  key: string;
  label: string;
  value: string;
}

function inputText(value: InputValue, labels: ReadonlyMap<string, string>): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return (Array.isArray(value) ? value : [value]).map((item) => labels.get(item) ?? item).join(', ');
}

/**
 * The applicant's latest answers with option labels. References to other
 * applicants (e.g. roommate) are shown separately from `participantRefs`.
 */
export function describeInputs(
  applicant: Pick<Applicant, 'activityInputs'>,
  events: readonly EventDefinition[],
): ApplicantInputLine[] {
  const lines: ApplicantInputLine[] = [];
  events.forEach((event) => event.activities.forEach((activity) => {
    const inputs = applicant.activityInputs?.[activity.activityId]?.inputs;
    if (!inputs) return;
    activity.inputFields?.forEach((field) => {
      const value = inputs[field.key];
      if (field.type === 'PARTICIPANT_REF' || value === undefined || value === '') return;
      if (Array.isArray(value) && value.length === 0) return;
      const labels = new Map((field.options ?? []).map((option) => [option.value, option.label]));
      lines.push({
        key: `${event.eventId}|${activity.activityId}|${field.key}`,
        label: field.label,
        value: inputText(value, labels),
      });
    });
  }));
  return lines;
}
