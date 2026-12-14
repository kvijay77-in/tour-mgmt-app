/**
 * Bank statement CSV formats: the form, its validation (mirrors the backend) and
 * a preview of the references a description gives. The backend checks again.
 * See docs/design/payments.md § Reconciliation.
 */

import type { BankFormat, BankFormatDefinition } from '../types/payments';

export const BANK_COLUMNS = ['date', 'type', 'description', 'debit', 'credit'] as const;
export type BankColumn = (typeof BANK_COLUMNS)[number];

export const BANK_COLUMN_LABELS: Record<BankColumn, string> = {
  date: 'Date column',
  type: 'Transaction type column',
  description: 'Description column',
  debit: 'Debit column',
  credit: 'Credit column',
};

export const MAX_FORMAT_FILE_BYTES = 5_242_880;
export const MAX_PATTERN_LENGTH = 200;
const MAX_HEADER_LENGTH = 100;
const MAX_HEADER_ROW_INDEX = 100;
const MAX_DATE_FORMATS = 5;
const MAX_PROVIDERS = 10;

const FORMAT_ID = /^[A-Z0-9_-]{1,40}$/;
const PROVIDER = /^[a-z][a-z0-9-]{0,29}$/;
const DATE_TOKENS = new Set(['DD', 'MM', 'MMM', 'YYYY', 'YY']);

export interface SettlementPatternDraft {
  provider: string;
  pattern: string;
}

export interface BankFormatDraft {
  formatId: string;
  headers: Record<BankColumn, string>;
  headerRowIndex: string;
  /** A tab is written as \t */
  delimiter: string;
  /** Comma separated */
  dateFormats: string;
  decimalSeparator: '.' | ',';
  utrPattern: string;
  settlementPatterns: SettlementPatternDraft[];
  /** Kept from the format; not edited */
  maxFileBytes: number;
}

export type BankFormatErrors = Partial<Record<
  'formatId' | BankColumn | 'headerRowIndex' | 'delimiter' | 'dateFormats' | 'utrPattern' | 'settlementPatterns',
  string
>>;

export function draftFromFormat(format: BankFormat): BankFormatDraft {
  return {
    formatId: format.formatId,
    headers: { ...format.headers },
    headerRowIndex: String(format.headerRowIndex),
    delimiter: format.delimiter === '\t' ? '\\t' : format.delimiter,
    dateFormats: format.dateFormats.join(', '),
    decimalSeparator: format.decimalSeparator,
    utrPattern: format.referencePatterns.utr,
    settlementPatterns: Object.entries(format.referencePatterns.settlementId)
      .map(([provider, pattern]) => ({ provider, pattern })),
    maxFileBytes: format.maxFileBytes,
  };
}

/** A new format starts as a copy of an existing one, without its name. */
export function newFormatDraft(template: BankFormat | undefined): BankFormatDraft {
  if (template) return { ...draftFromFormat(template), formatId: '' };
  return {
    formatId: '',
    headers: { date: '', type: '', description: '', debit: '', credit: '' },
    headerRowIndex: '0',
    delimiter: ',',
    dateFormats: 'DD/MM/YYYY',
    decimalSeparator: '.',
    utrPattern: '',
    settlementPatterns: [],
    maxFileBytes: MAX_FORMAT_FILE_BYTES,
  };
}

function splitDateFormats(value: string): string[] {
  return value.split(',').map((part) => part.trim()).filter(Boolean);
}

/** Day, month and year once each, e.g. DD/MM/YYYY or DD MMM YY. */
export function isDateFormat(value: string): boolean {
  const parts = value.split(/[-/. ]/);
  return parts.length === 3
    && parts.every((part) => DATE_TOKENS.has(part))
    && new Set(parts.map((part) => part[0])).size === 3;
}

export function isValidPattern(pattern: string): boolean {
  if (!pattern.trim() || pattern.length > MAX_PATTERN_LENGTH) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

const PATTERN_ERROR = `A valid regular expression of at most ${MAX_PATTERN_LENGTH} characters`;

/**
 * @param takenIds IDs a new format may not use, as saving would replace that format.
 */
export function validateBankFormat(draft: BankFormatDraft, takenIds: readonly string[] = []): BankFormatErrors {
  const errors: BankFormatErrors = {};
  if (!FORMAT_ID.test(draft.formatId)) errors.formatId = '1–40 of A–Z, 0–9, _ and -';
  else if (takenIds.includes(draft.formatId)) errors.formatId = 'A format with this ID exists';

  const seen = new Set<string>();
  for (const column of BANK_COLUMNS) {
    const name = draft.headers[column].trim();
    if (!name) errors[column] = 'Required';
    else if (name.length > MAX_HEADER_LENGTH) errors[column] = `At most ${MAX_HEADER_LENGTH} characters`;
    else if (seen.has(name.toLowerCase())) errors[column] = 'Used by another column';
    seen.add(name.toLowerCase());
  }

  const index = draft.headerRowIndex.trim();
  if (!/^\d+$/.test(index) || Number(index) > MAX_HEADER_ROW_INDEX) {
    errors.headerRowIndex = `A number from 0 to ${MAX_HEADER_ROW_INDEX}`;
  }

  const delimiter = draft.delimiter === '\\t' ? '\t' : draft.delimiter;
  if (delimiter.length !== 1 || '"\r\n'.includes(delimiter)) errors.delimiter = 'One character (\\t for a tab)';

  const dateFormats = splitDateFormats(draft.dateFormats);
  if (dateFormats.length < 1 || dateFormats.length > MAX_DATE_FORMATS || !dateFormats.every(isDateFormat)) {
    errors.dateFormats = `1–${MAX_DATE_FORMATS} formats of DD, MM or MMM, and YYYY or YY, separated by commas`;
  }

  if (!isValidPattern(draft.utrPattern)) errors.utrPattern = PATTERN_ERROR;

  const providers = draft.settlementPatterns.map((entry) => entry.provider.trim());
  if (providers.length > MAX_PROVIDERS) {
    errors.settlementPatterns = `At most ${MAX_PROVIDERS} providers`;
  } else if (!providers.every((provider) => PROVIDER.test(provider))) {
    errors.settlementPatterns = 'Provider names are lower-case letters, digits and hyphens';
  } else if (new Set(providers).size !== providers.length) {
    errors.settlementPatterns = 'Each provider once';
  } else if (!draft.settlementPatterns.every((entry) => isValidPattern(entry.pattern))) {
    errors.settlementPatterns = `Each pattern: ${PATTERN_ERROR.toLowerCase()}`;
  }
  return errors;
}

/** Only for a draft that passed validation. */
export function buildBankFormat(draft: BankFormatDraft): { formatId: string; body: BankFormatDefinition } {
  const headers = {} as BankFormatDefinition['headers'];
  for (const column of BANK_COLUMNS) headers[column] = draft.headers[column].trim();
  return {
    formatId: draft.formatId,
    body: {
      headers,
      headerRowIndex: Number(draft.headerRowIndex.trim()),
      delimiter: draft.delimiter === '\\t' ? '\t' : draft.delimiter,
      dateFormats: splitDateFormats(draft.dateFormats),
      decimalSeparator: draft.decimalSeparator,
      referencePatterns: {
        utr: draft.utrPattern,
        settlementId: Object.fromEntries(
          draft.settlementPatterns.map((entry) => [entry.provider.trim(), entry.pattern]),
        ),
      },
      maxFileBytes: draft.maxFileBytes,
    },
  };
}

/**
 * The references a description gives, as the backend finds them: settlement IDs
 * first, then UTRs; a pattern with a group yields its first group. Invalid
 * patterns find nothing.
 */
export function extractReferences(
  description: string,
  draft: Pick<BankFormatDraft, 'utrPattern' | 'settlementPatterns'>,
): string[] {
  const found: string[] = [];
  const patterns = [...draft.settlementPatterns.map((entry) => entry.pattern), draft.utrPattern];
  for (const pattern of patterns) {
    if (!isValidPattern(pattern)) continue;
    for (const match of description.matchAll(new RegExp(pattern, 'g'))) {
      const value = match.length > 1 ? match[1] : match[0];
      if (value && !found.includes(value)) found.push(value);
    }
  }
  return found;
}
