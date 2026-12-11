/**
 * Participant scope and activity effect rules for event definitions.
 * Mirrors the backend rules; the server stays authoritative.
 * See docs/design/events.md.
 */

import type {
  ActivityEffect,
  EventActivity,
  EventDefinition,
  InputField,
  InputFieldType,
  ParticipantScope,
} from '../types/models';
import { validateDateRange } from './eventWindows';

export const PARTICIPANT_SCOPE_LABELS: Record<ParticipantScope, string> = {
  TOUR_RIDER: 'Tour riders',
  APPLICANT: 'Applicants (registration)',
};

export const EFFECT_LABELS: Record<ActivityEffect, string> = {
  NONE: 'No effect',
  CREATE_PARTICIPANT: 'Pre-register applicant',
  SET_STATUS: 'Decide applicant status',
  WITHDRAW_PARTICIPANT: 'Withdraw applicant',
  ALLOCATE_RIDER_ID: 'Allocate Rider ID',
  CAPTURE_INPUT: 'Collect inputs',
};

const SCOPE_EFFECTS: Record<ParticipantScope, readonly ActivityEffect[]> = {
  TOUR_RIDER: ['NONE', 'CAPTURE_INPUT'],
  APPLICANT: [
    'NONE',
    'CREATE_PARTICIPANT',
    'SET_STATUS',
    'WITHDRAW_PARTICIPANT',
    'ALLOCATE_RIDER_ID',
    'CAPTURE_INPUT',
  ],
};

/** Effects a rider can never record, whatever the self-service flags say. */
const STAFF_ONLY_EFFECTS: readonly ActivityEffect[] = ['SET_STATUS', 'ALLOCATE_RIDER_ID'];

export function scopeOf(event: Pick<EventDefinition, 'participantScope'> | null | undefined): ParticipantScope {
  return event?.participantScope ?? 'TOUR_RIDER';
}

export function isApplicantEvent(
  event: Pick<EventDefinition, 'participantScope'> | null | undefined,
): boolean {
  return scopeOf(event) === 'APPLICANT';
}

export function effectOf(activity: Pick<EventActivity, 'effect'>): ActivityEffect {
  return activity.effect ?? 'NONE';
}

export function effectsForScope(scope: ParticipantScope): readonly ActivityEffect[] {
  return SCOPE_EFFECTS[scope];
}

export function isStaffOnlyEffect(effect: ActivityEffect | undefined): boolean {
  return effect !== undefined && STAFF_ONLY_EFFECTS.includes(effect);
}

/** Opt-out is only meaningful for activities that do not change the participant. */
export function effectAllowsOptOut(effect: ActivityEffect | undefined): boolean {
  return effect === undefined || effect === 'NONE' || effect === 'CAPTURE_INPUT';
}

// ---------------------------------------------------------------------------
// Input fields and activity extensions
// ---------------------------------------------------------------------------

export const INPUT_FIELD_TYPE_LABELS: Record<InputFieldType, string> = {
  TEXT: 'Text',
  SELECT: 'Pick one',
  MULTI_SELECT: 'Pick several',
  BOOLEAN: 'Yes / no',
  PARTICIPANT_REF: 'Another applicant',
};

export const MAX_INPUT_FIELDS = 10;
export const MAX_INPUT_OPTIONS = 30;
const MAX_TEXT_LENGTH = 2000;
const MAX_LABEL_LENGTH = 100;

const INPUT_KEY_PATTERN = /^[a-z][a-zA-Z0-9]{0,29}$/;
const OPTION_VALUE_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
const DECISION_VALUE_PATTERN = /^[A-Z][A-Z0-9_]{0,29}$/;

export function inputTypesForScope(scope: ParticipantScope): readonly InputFieldType[] {
  const types: InputFieldType[] = ['TEXT', 'SELECT', 'MULTI_SELECT', 'BOOLEAN'];
  return scope === 'APPLICANT' ? [...types, 'PARTICIPANT_REF'] : types;
}

function isOptionType(type: InputFieldType): boolean {
  return type === 'SELECT' || type === 'MULTI_SELECT';
}

/** The backend rejects attributes that do not belong to the field type. */
function toInputField(field: InputField): InputField {
  const result: InputField = {
    key: field.key.trim(),
    label: field.label.trim(),
    type: field.type,
    required: field.required,
  };
  if (isOptionType(field.type)) {
    result.options = (field.options ?? []).map((option) => ({
      value: option.value.trim(),
      label: option.label.trim(),
    }));
  }
  if (field.type === 'PARTICIPANT_REF') result.refAllowedStatuses = field.refAllowedStatuses ?? [];
  if (field.type === 'TEXT' && field.maxLength !== undefined) result.maxLength = field.maxLength;
  return result;
}

export type ActivityExtensions = Pick<
  EventActivity,
  | 'effect'
  | 'decisionOptions'
  | 'eligibleStatuses'
  | 'inputFields'
  | 'opensOn'
  | 'closesOn'
  | 'notifyOnRecordRuleId'
>;

/**
 * The extension fields to send for an activity of the given scope. Settings
 * that do not apply are left out (the activity list replaces the stored one).
 */
export function toActivityExtensions(activity: EventActivity, scope: ParticipantScope): ActivityExtensions {
  const isApplicant = scope === 'APPLICANT';
  const effect = effectOf(activity);
  const applies = effectsForScope(scope).includes(effect);
  const result: ActivityExtensions = {};

  if (applies && effect !== 'NONE') result.effect = effect;
  if (applies && effect === 'SET_STATUS') {
    result.decisionOptions = (activity.decisionOptions ?? []).map((option) => ({
      value: option.value.trim(),
      label: option.label.trim(),
      targetStatus: option.targetStatus,
    }));
  }
  if (isApplicant && effect !== 'CREATE_PARTICIPANT' && activity.eligibleStatuses?.length) {
    result.eligibleStatuses = activity.eligibleStatuses;
  }
  const fields = (activity.inputFields ?? [])
    .filter((field) => inputTypesForScope(scope).includes(field.type))
    .map(toInputField);
  if (fields.length) result.inputFields = fields;
  if (activity.opensOn?.trim()) result.opensOn = activity.opensOn.trim();
  if (activity.closesOn?.trim()) result.closesOn = activity.closesOn.trim();
  if (isApplicant && activity.notifyOnRecordRuleId?.trim()) {
    result.notifyOnRecordRuleId = activity.notifyOnRecordRuleId.trim();
  }
  return result;
}

function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

function validLabel(label: string): boolean {
  return Boolean(label) && label.length <= MAX_LABEL_LENGTH;
}

function inputFieldsError(fields: readonly InputField[]): string | null {
  if (fields.length > MAX_INPUT_FIELDS) return `Use at most ${MAX_INPUT_FIELDS} input fields.`;
  if (hasDuplicates(fields.map((field) => field.key))) return 'Input field keys must be different.';
  for (const field of fields) {
    if (!INPUT_KEY_PATTERN.test(field.key)) {
      return 'Each input key starts with a lowercase letter and uses letters or digits (max 30).';
    }
    if (!validLabel(field.label)) return `Enter a label (max 100 characters) for "${field.key}".`;
    if (field.options) {
      if (field.options.length === 0 || field.options.length > MAX_INPUT_OPTIONS) {
        return `"${field.label}" needs 1 to ${MAX_INPUT_OPTIONS} options.`;
      }
      if (field.options.some((option) => !OPTION_VALUE_PATTERN.test(option.value) || !validLabel(option.label))) {
        return `Options of "${field.label}" need a value (letters, digits, _ or -) and a label.`;
      }
      if (hasDuplicates(field.options.map((option) => option.value))) {
        return `Option values of "${field.label}" must be different.`;
      }
    }
    if (field.refAllowedStatuses && field.refAllowedStatuses.length === 0) {
      return `Choose which applicants may be named in "${field.label}".`;
    }
    if (field.maxLength !== undefined && (field.maxLength < 1 || field.maxLength > MAX_TEXT_LENGTH)) {
      return `The maximum length of "${field.label}" must be 1 to ${MAX_TEXT_LENGTH}.`;
    }
  }
  return null;
}

export type ActivityExtensionError = 'window' | 'effect' | 'decisionOptions' | 'inputFields';

/**
 * Client checks mirroring the backend, per activity (in sequence order).
 * Returns errors keyed `<activityId>.<field>`.
 */
export function validateActivityExtensions(
  activities: readonly EventActivity[],
  scope: ParticipantScope,
  eventDates: { startDate: string; endDate: string },
): Record<string, string> {
  const errors: Record<string, string> = {};
  const creators = activities.filter((activity) => effectOf(activity) === 'CREATE_PARTICIPANT');

  activities.forEach((activity, index) => {
    const key = activity.activityId;
    const extensions = toActivityExtensions(activity, scope);

    const windowError = validateDateRange(extensions.opensOn, extensions.closesOn, {
      within: { opensOn: eventDates.startDate, closesOn: eventDates.endDate },
      withinLabel: 'event',
    });
    if (windowError) errors[`${key}.window`] = windowError;

    if (extensions.effect === 'CREATE_PARTICIPANT') {
      if (creators.length > 1) {
        errors[`${key}.effect`] = 'Only one activity can pre-register applicants.';
      } else if (index !== 0 || activity.prerequisiteActivityIds.length > 0) {
        errors[`${key}.effect`] = 'The pre-registration activity must be first, with no prerequisites.';
      }
    }

    if (extensions.effect === 'SET_STATUS') {
      const options = extensions.decisionOptions ?? [];
      if (options.length === 0) {
        errors[`${key}.decisionOptions`] = 'Add at least one decision option.';
      } else if (options.some((option) => !DECISION_VALUE_PATTERN.test(option.value) || !validLabel(option.label))) {
        errors[`${key}.decisionOptions`] = 'Each option needs a value (capital letters, digits or _) and a label.';
      } else if (hasDuplicates(options.map((option) => option.value))) {
        errors[`${key}.decisionOptions`] = 'Decision option values must be different.';
      }
    }

    if (extensions.effect === 'CAPTURE_INPUT' && !extensions.inputFields) {
      errors[`${key}.inputFields`] = 'Add at least one input field.';
    } else {
      const inputError = inputFieldsError(extensions.inputFields ?? []);
      if (inputError) errors[`${key}.inputFields`] = inputError;
    }
  });
  return errors;
}
