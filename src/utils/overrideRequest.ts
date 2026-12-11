/**
 * Builds the per-activity occurrence override sent by the override editor.
 * See docs/design/events.md.
 */

import type { UpsertActivityOverrideRequest } from '../types/api';
import type { ActivityOverride, InputField } from '../types/models';

export interface OverrideForm {
  activityId: string;
  enabled: boolean | null;
  /** Overrides can only switch self-service off */
  selfServiceOff: boolean;
  skipped: boolean | null;
  allowedTypeCodes: string[] | null;
  note: string;
  opensOn: string;
  closesOn: string;
  /** Switched-off option values per input field key */
  disabledInputOptions: Record<string, readonly string[]>;
}

/** Drops fields and values the activity no longer has; null when nothing is off. */
function toDisabledOptions(
  disabled: Record<string, readonly string[]>,
  fields: readonly InputField[],
): Record<string, string[]> | null {
  const result: Record<string, string[]> = {};
  fields.forEach((field) => {
    const off = (field.options ?? [])
      .map((option) => option.value)
      .filter((value) => disabled[field.key]?.includes(value));
    if (off.length > 0) result[field.key] = off;
  });
  return Object.keys(result).length > 0 ? result : null;
}

/**
 * A field sent as null is cleared. The backend rejects `skipped: null`, so
 * "inherit" omits it, or sends false when a value is already stored.
 */
export function buildOverrideRequest(
  form: OverrideForm,
  stored: ActivityOverride | undefined,
  inputFields: readonly InputField[],
): UpsertActivityOverrideRequest {
  const skipped = form.skipped ?? (typeof stored?.skipped === 'boolean' ? false : null);
  return {
    activityId: form.activityId,
    enabled: form.enabled,
    selfServiceAllowed: form.selfServiceOff ? false : null,
    ...(skipped === null ? {} : { skipped }),
    allowedTypeCodes: form.allowedTypeCodes,
    note: form.note.trim() || null,
    opensOn: form.opensOn.trim() || null,
    closesOn: form.closesOn.trim() || null,
    disabledInputOptions: toDisabledOptions(form.disabledInputOptions, inputFields),
  };
}

/** Whether saving this request removes the override (a note alone is not kept). */
export function removesOverride(request: UpsertActivityOverrideRequest): boolean {
  const { activityId: _activityId, note: _note, ...fields } = request;
  return Object.values(fields).every((value) => value === null);
}
