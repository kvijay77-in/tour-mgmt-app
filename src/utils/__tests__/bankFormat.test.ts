import { describe, expect, it } from '@jest/globals';
import type { BankFormat } from '../../types/payments';
import {
  buildBankFormat,
  draftFromFormat,
  extractReferences,
  isDateFormat,
  isValidPattern,
  newFormatDraft,
  validateBankFormat,
} from '../bankFormat';

const DEFAULT: BankFormat = {
  formatId: 'DEFAULT',
  headers: { date: 'date', type: 'transaction type', description: 'description', debit: 'debit amount', credit: 'credit amount' },
  headerRowIndex: 0,
  delimiter: ',',
  dateFormats: ['DD/MM/YYYY', 'YYYY-MM-DD'],
  decimalSeparator: '.',
  referencePatterns: { utr: '\\b\\d{12}\\b', settlementId: { mock: '\\bmock_stl_[A-Za-z0-9]+\\b' } },
  maxFileBytes: 5242880,
  edited: false,
};

const draft = () => draftFromFormat(DEFAULT);

describe('bank format form', () => {
  it('sends a stored format back unchanged', () => {
    const { formatId: _formatId, edited: _edited, ...body } = DEFAULT;
    expect(validateBankFormat(draft())).toEqual({});
    expect(buildBankFormat(draft())).toEqual({ formatId: 'DEFAULT', body });
  });

  it('writes a tab delimiter as \\t', () => {
    const tabbed = draftFromFormat({ ...DEFAULT, delimiter: '\t' });
    expect(tabbed.delimiter).toBe('\\t');
    expect(validateBankFormat(tabbed)).toEqual({});
    expect(buildBankFormat(tabbed).body.delimiter).toBe('\t');
  });

  it('starts a new format as a copy without a name, which cannot replace another', () => {
    const copy = newFormatDraft(DEFAULT);
    expect(copy.formatId).toBe('');
    expect(validateBankFormat(copy).formatId).toBeDefined();
    expect(validateBankFormat({ ...copy, formatId: 'DEFAULT' }, ['DEFAULT']).formatId).toMatch(/exists/);
    expect(validateBankFormat({ ...copy, formatId: 'AXIS' }, ['DEFAULT'])).toEqual({});
    expect(newFormatDraft(undefined).maxFileBytes).toBe(5242880);
  });

  it('rejects missing and repeated header names, ignoring case', () => {
    const errors = validateBankFormat({ ...draft(), headers: { ...draft().headers, date: ' ', credit: 'Debit Amount' } });
    expect(errors.date).toBe('Required');
    expect(errors.credit).toBe('Used by another column');
  });

  it.each<['headerRowIndex' | 'delimiter' | 'dateFormats' | 'utrPattern', string]>([
    ['headerRowIndex', '101'],
    ['headerRowIndex', 'one'],
    ['delimiter', ',,'],
    ['delimiter', '"'],
    ['dateFormats', ''],
    ['dateFormats', 'DD/MM'],
    ['utrPattern', '('],
  ])('rejects %s %p', (field, value) => {
    expect(validateBankFormat({ ...draft(), [field]: value })[field]).toBeDefined();
  });

  it('checks provider names, repeats and patterns', () => {
    const check = (settlementPatterns: { provider: string; pattern: string }[]) =>
      validateBankFormat({ ...draft(), settlementPatterns }).settlementPatterns;
    expect(check([])).toBeUndefined();
    expect(check([{ provider: 'Mock', pattern: 'x' }])).toBeDefined();
    expect(check([{ provider: 'mock', pattern: 'x' }, { provider: 'mock', pattern: 'y' }])).toBeDefined();
    expect(check([{ provider: 'mock', pattern: '[' }])).toBeDefined();
  });

  it('accepts date formats of each part once', () => {
    expect(isDateFormat('DD MMM YY')).toBe(true);
    expect(isDateFormat('YYYY.MM.DD')).toBe(true);
    expect(isDateFormat('DD/DD/YYYY')).toBe(false);
    expect(isDateFormat('D/M/YYYY')).toBe(false);
  });

  it('refuses empty and over-long patterns', () => {
    expect(isValidPattern('  ')).toBe(false);
    expect(isValidPattern('a'.repeat(201))).toBe(false);
  });
});

describe('extractReferences', () => {
  it('gives settlement IDs first, then UTRs, without repeats', () => {
    expect(extractReferences('NEFT 412345678901 mock_stl_20261205 412345678901', draft()))
      .toEqual(['mock_stl_20261205', '412345678901']);
  });

  it('takes the first group when a pattern has one', () => {
    expect(extractReferences('UTR:ABC123 end', { utrPattern: 'UTR:(\\w+)', settlementPatterns: [] }))
      .toEqual(['ABC123']);
  });

  it('finds nothing with an invalid pattern or no match', () => {
    expect(extractReferences('text', { utrPattern: '(', settlementPatterns: [] })).toEqual([]);
    expect(extractReferences('cash deposit', draft())).toEqual([]);
  });
});
