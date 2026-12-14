/**
 * Settlements, bank uploads and the reconciliation report: labels, the period
 * form and the statement upload rules.
 * See docs/design/payments.md § Reconciliation.
 */

import type {
  BankFormat,
  BankLineStatus,
  BankUpload,
  BankUploadStatus,
  SettlementBankMatchStatus,
  SettlementLine,
} from '../types/payments';
import { toLocalDateString } from './dates';
import { isCalendarDate, PaymentTone } from './paymentPresentation';

export const BANK_LINE_STATUS_LABELS: Record<BankLineStatus, string> = {
  UNMATCHED: 'Unmatched',
  SUGGESTED: 'Suggested',
  MATCHED: 'Matched',
  MANUAL: 'Matched by hand',
  IGNORED: 'Ignored',
};

export const BANK_LINE_TONES: Record<BankLineStatus, PaymentTone> = {
  UNMATCHED: 'danger',
  SUGGESTED: 'warning',
  MATCHED: 'success',
  MANUAL: 'success',
  IGNORED: 'neutral',
};

export const BANK_MATCH_LABELS: Record<SettlementBankMatchStatus, string> = {
  UNMATCHED: 'Not in a statement',
  SUGGESTED: 'Suggested',
  MATCHED: 'Matched',
};

export const BANK_MATCH_TONES: Record<SettlementBankMatchStatus, PaymentTone> = {
  UNMATCHED: 'neutral',
  SUGGESTED: 'warning',
  MATCHED: 'success',
};

export const SETTLEMENT_RESULT_LABELS: Record<SettlementLine['result'], string> = {
  SETTLED: 'Settled',
  AMOUNT_MISMATCH: 'Amount mismatch',
  UNKNOWN: 'Unknown',
};

export const SETTLEMENT_RESULT_TONES: Record<SettlementLine['result'], PaymentTone> = {
  SETTLED: 'success',
  AMOUNT_MISMATCH: 'danger',
  UNKNOWN: 'danger',
};

export const SETTLEMENT_LINE_LABELS: Record<SettlementLine['type'], string> = {
  PAYMENT: 'Payment',
  REFUND: 'Refund',
};

export const UPLOAD_STATUS_LABELS: Record<BankUploadStatus, string> = {
  PENDING: 'Waiting',
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
  FAILED: 'Failed',
};

export const UPLOAD_STATUS_TONES: Record<BankUploadStatus, PaymentTone> = {
  PENDING: 'info',
  PROCESSING: 'warning',
  COMPLETED: 'success',
  REJECTED: 'danger',
  FAILED: 'danger',
};

export interface Period {
  from: string;
  to: string;
}

export type PeriodErrors = Partial<Record<keyof Period, string>>;

/** This month up to today. */
export function defaultPeriod(today: Date = new Date()): Period {
  return { from: toLocalDateString(new Date(today.getFullYear(), today.getMonth(), 1)), to: toLocalDateString(today) };
}

/**
 * @param required the report needs both dates; a list filter needs neither.
 */
export function validatePeriod(period: Period, required: boolean): { period: Period; errors: PeriodErrors } {
  const from = period.from.trim();
  const to = period.to.trim();
  const errors: PeriodErrors = {};
  for (const [key, value] of [['from', from], ['to', to]] as const) {
    if (!value) {
      if (required) errors[key] = 'Required';
    } else if (!isCalendarDate(value)) errors[key] = 'Use YYYY-MM-DD';
  }
  if (from && to && !errors.from && !errors.to && from > to) errors.to = 'Must not be before the start date';
  return { period: { from, to }, errors };
}

export function reportFileName({ from, to }: Period): string {
  return `reconciliation-${from}-to-${to}.csv`;
}

/** Adds the next page, replacing items that moved between pages. */
export function mergePages<T>(current: T[], next: T[], key: (item: T) => string): T[] {
  const keys = new Set(next.map(key));
  return [...current.filter((item) => !keys.has(key(item))), ...next];
}

export function isUploadFinished(status: BankUploadStatus): boolean {
  return status === 'COMPLETED' || status === 'REJECTED' || status === 'FAILED';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Why the picked file cannot be uploaded with the format, or null. */
export function validateStatementFile(
  file: { name: string; size: number },
  format: Pick<BankFormat, 'maxFileBytes'> | undefined,
): string | null {
  if (!file.name.toLowerCase().endsWith('.csv')) return 'Choose a .csv file.';
  if (!file.size) return 'The file is empty.';
  if (format && file.size > format.maxFileBytes) {
    return `The file is ${formatBytes(file.size)}; at most ${formatBytes(format.maxFileBytes)} is allowed.`;
  }
  return null;
}

/** What a completed upload did. Skipped lines were in an earlier statement. */
export function uploadCounts(counts: NonNullable<BankUpload['counts']>): string {
  return [
    `${counts.rows} rows`,
    `${counts.matched} matched`,
    `${counts.suggested} suggested`,
    `${counts.unmatched} unmatched`,
    `${counts.skipped} skipped as already imported`,
  ].join(' · ');
}

/** Lower-case hex of a digest. */
export function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
