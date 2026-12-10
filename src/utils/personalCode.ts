/**
 * Personal code rules (mirrors the backend). The length is fixed when the
 * enabled ID_CODE_FORMAT reads the code out of a QR value by position.
 * See docs/design/rider-profile.md.
 */

import type { IdCodeFormatConfig } from '../types/config';

const MAX_LENGTH = 20;
const PATTERN = new RegExp(`^[A-Z0-9]{1,${MAX_LENGTH}}$`);

export function normalizePersonalCode(value: string): string {
  return value.trim().toUpperCase();
}

export function requiredPersonalCodeLength(format: IdCodeFormatConfig | null): number | null {
  return format?.method === 'SUBSTRING' ? format.personalCode.length : null;
}

export function personalCodeHint(format: IdCodeFormatConfig | null): string {
  const length = requiredPersonalCodeLength(format);
  return length
    ? `${length} letters or digits.`
    : `Up to ${MAX_LENGTH} letters or digits.`;
}

/** Message for an invalid (normalised) code, or null. */
export function validatePersonalCode(code: string, format: IdCodeFormatConfig | null): string | null {
  const length = requiredPersonalCodeLength(format);
  if (!PATTERN.test(code) || (length !== null && code.length !== length)) {
    return `Enter ${personalCodeHint(format).replace(/\.$/, '').toLowerCase()}.`;
  }
  return null;
}
