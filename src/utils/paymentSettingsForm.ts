/**
 * Payment settings and merchant forms: drafts, validation (mirroring the backend
 * rules) and the partial update holding only what changed.
 */

import type {
  PaymentMerchant,
  PaymentMerchantFields,
  PaymentSettings,
  UpdatePaymentSettingsRequest,
} from '../types/payments';
import { formatPaise, rupeesToPaise } from './money';

export type FormErrors<T> = Partial<Record<keyof T, string>>;

// ---------------------------------------------------------------------------
// Tuning settings
// ---------------------------------------------------------------------------

export interface TuningDraft {
  /** Rupees */
  maxAmount: string;
  sessionTtlMinutes: string;
  pollIntervalMinutes: string;
  settlementFetchHourIst: string;
}

export const TUNING_LABELS: Record<keyof TuningDraft, string> = {
  maxAmount: 'Maximum amount (₹)',
  sessionTtlMinutes: 'Session expiry (minutes)',
  pollIntervalMinutes: 'Status check interval (minutes)',
  settlementFetchHourIst: 'Settlement fetch hour (IST, 0–23)',
};

export function toTuningDraft(settings: PaymentSettings): TuningDraft {
  return {
    maxAmount: formatPaise(settings.maxAmountPaise).replace('₹', ''),
    sessionTtlMinutes: String(settings.sessionTtlMinutes),
    pollIntervalMinutes: String(settings.pollIntervalMinutes),
    settlementFetchHourIst: String(settings.settlementFetchHourIst),
  };
}

function wholeNumber(value: string): number | null {
  const trimmed = value.trim();
  return /^\d{1,12}$/.test(trimmed) ? Number(trimmed) : null;
}

export function validateTuningDraft(draft: TuningDraft): FormErrors<TuningDraft> {
  const errors: FormErrors<TuningDraft> = {};
  const paise = rupeesToPaise(draft.maxAmount);
  if (paise === null || paise < 100) errors.maxAmount = 'Enter an amount of at least ₹1.';
  for (const key of ['sessionTtlMinutes', 'pollIntervalMinutes'] as const) {
    const value = wholeNumber(draft[key]);
    if (value === null || value < 1) errors[key] = 'Enter a whole number of minutes, 1 or more.';
  }
  const hour = wholeNumber(draft.settlementFetchHourIst);
  if (hour === null || hour > 23) errors.settlementFetchHourIst = 'Enter an hour from 0 to 23.';
  return errors;
}

/** Changed values of a valid draft. */
export function tuningChanges(draft: TuningDraft, settings: PaymentSettings): UpdatePaymentSettingsRequest {
  const next = {
    maxAmountPaise: rupeesToPaise(draft.maxAmount),
    sessionTtlMinutes: wholeNumber(draft.sessionTtlMinutes),
    pollIntervalMinutes: wholeNumber(draft.pollIntervalMinutes),
    settlementFetchHourIst: wholeNumber(draft.settlementFetchHourIst),
  };
  const changes: UpdatePaymentSettingsRequest = {};
  for (const [key, value] of Object.entries(next) as [keyof typeof next, number | null][]) {
    if (value !== null && value !== settings[key]) changes[key] = value;
  }
  return changes;
}

// ---------------------------------------------------------------------------
// Merchant
// ---------------------------------------------------------------------------

export type MerchantDraft = Required<PaymentMerchantFields>;

export const MERCHANT_LABELS: Record<keyof MerchantDraft, string> = {
  merchantId: 'Merchant ID',
  displayName: 'Display name',
  payeeVpa: 'Payee VPA',
  settlementAccountMasked: 'Settlement account (masked)',
  provider: 'Gateway provider',
  contactName: 'Contact name',
  contactEmail: 'Contact email',
  contactPhone: 'Contact phone',
};

export const MERCHANT_KEYS = Object.keys(MERCHANT_LABELS) as (keyof MerchantDraft)[];

const atMost100 = (value: string) => (value.length > 100 ? 'Use at most 100 characters.' : null);
const matches = (pattern: RegExp, message: string) => (value: string) => (pattern.test(value) ? null : message);

const MERCHANT_RULES: Record<keyof MerchantDraft, (value: string) => string | null> = {
  merchantId: atMost100,
  displayName: atMost100,
  payeeVpa: matches(/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/, 'Use the name@handle form.'),
  settlementAccountMasked: matches(
    /^(?=.{1,34}$)[Xx*\- ]*\d{0,4}$/,
    'Mask the account and show at most the last 4 digits, for example XXXXXX4321.',
  ),
  provider: matches(/^[a-z][a-z0-9-]{0,29}$/, 'Use lower-case letters, digits and hyphens.'),
  contactName: atMost100,
  contactEmail: matches(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, 'Enter a valid email address.'),
  contactPhone: matches(/^\+?[0-9][0-9 -]{5,18}[0-9]$/, 'Enter a phone number, for example +919800000000.'),
};

export function toMerchantDraft(merchant: PaymentMerchant): MerchantDraft {
  return Object.fromEntries(MERCHANT_KEYS.map((key) => [key, merchant[key] ?? ''])) as MerchantDraft;
}

/** Empty fields are allowed only when they were never set: the backend cannot clear a value. */
export function validateMerchantDraft(draft: MerchantDraft, merchant: PaymentMerchant): FormErrors<MerchantDraft> {
  const errors: FormErrors<MerchantDraft> = {};
  for (const key of MERCHANT_KEYS) {
    const value = draft[key].trim();
    if (!value) {
      if (merchant[key]) errors[key] = 'A saved value cannot be removed.';
      continue;
    }
    const error = MERCHANT_RULES[key](value);
    if (error) errors[key] = error;
  }
  return errors;
}

export function merchantChanges(draft: MerchantDraft, merchant: PaymentMerchant): PaymentMerchantFields {
  const changes: PaymentMerchantFields = {};
  for (const key of MERCHANT_KEYS) {
    const value = draft[key].trim();
    if (value && value !== (merchant[key] ?? '')) changes[key] = value;
  }
  return changes;
}
