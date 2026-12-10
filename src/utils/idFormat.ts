/**
 * Pre-registration and Rider ID formats (AppConfig ID_SEQUENCE). Mirrors the
 * backend, which issues the IDs. See docs/design/tour-setup.md.
 */

import type { IdFormat, IdSequenceConfig, IdSequenceKind } from '../types/models';

export const ID_SEQUENCE_KINDS: readonly IdSequenceKind[] = ['PRE_REGISTRATION', 'RIDER'];

export const ID_SEQUENCE_KIND_LABELS: Record<IdSequenceKind, string> = {
  PRE_REGISTRATION: 'Pre-registration ID',
  RIDER: 'Rider ID',
};

export type ResolvedIdFormats = Record<IdSequenceKind, IdFormat>;

/** Used by the backend when no DEFAULT row is stored. */
export const BUILT_IN_ID_FORMATS: ResolvedIdFormats = {
  PRE_REGISTRATION: { prefix: 'P', startAt: 1, maxValue: 999, padLength: 0 },
  RIDER: { prefix: 'R', startAt: 1, maxValue: 999, padLength: 0 },
};

export const MAX_ID_NUMBER = 999999;
export const MAX_PAD_LENGTH = 6;
const PREFIX_PATTERN = /^[A-Z]{1,4}$/;

export function formatId(format: Pick<IdFormat, 'prefix' | 'padLength'>, value: number): string {
  return `${format.prefix}${String(value).padStart(format.padLength, '0')}`;
}

/**
 * A tour's formats: the copy locked on the tour once it has issued an ID, else
 * its override over the default.
 */
export function resolveIdFormats(
  locked: IdSequenceConfig | null | undefined,
  override: IdSequenceConfig | null | undefined,
  defaults: IdSequenceConfig | null | undefined,
): ResolvedIdFormats {
  return { ...BUILT_IN_ID_FORMATS, ...defaults, ...(locked ?? override) };
}

/** The ID the backend issues next (unless it is already taken), or null when used up. */
export function nextIdPreview(format: IdFormat, issuedCount: number): string | null {
  const next = format.startAt + issuedCount;
  return next > format.maxValue ? null : formatId(format, next);
}

/** Message for an invalid format of one ID kind, or null. */
export function validateIdFormat(format: IdFormat): string | null {
  if (!PREFIX_PATTERN.test(format.prefix)) return 'The prefix must be 1 to 4 capital letters.';
  if (!Number.isInteger(format.startAt) || format.startAt < 1) return 'Start at must be 1 or more.';
  if (!Number.isInteger(format.maxValue) || format.maxValue < format.startAt || format.maxValue > MAX_ID_NUMBER) {
    return `Maximum must be from the start number up to ${MAX_ID_NUMBER}.`;
  }
  if (!Number.isInteger(format.padLength) || format.padLength < 0 || format.padLength > MAX_PAD_LENGTH) {
    return `Padding must be 0 to ${MAX_PAD_LENGTH}.`;
  }
  return null;
}

/** An ID format as typed into the editor. */
export type IdFormatDraft = Record<keyof IdFormat, string>;

export function toIdFormatDraft(format: IdFormat): IdFormatDraft {
  return {
    prefix: format.prefix,
    startAt: String(format.startAt),
    maxValue: String(format.maxValue),
    padLength: String(format.padLength),
  };
}

export function fromIdFormatDraft(draft: IdFormatDraft): IdFormat {
  const toNumber = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN);
  return {
    prefix: draft.prefix.trim().toUpperCase(),
    startAt: toNumber(draft.startAt),
    maxValue: toNumber(draft.maxValue),
    padLength: toNumber(draft.padLength),
  };
}

/** First problem of a tour's formats (every kind, and distinct prefixes), or null. */
export function validateIdFormats(formats: ResolvedIdFormats): string | null {
  for (const kind of ID_SEQUENCE_KINDS) {
    const error = validateIdFormat(formats[kind]);
    if (error) return `${ID_SEQUENCE_KIND_LABELS[kind]}: ${error}`;
  }
  return formats.PRE_REGISTRATION.prefix === formats.RIDER.prefix
    ? 'The pre-registration ID and Rider ID prefixes must differ.'
    : null;
}
