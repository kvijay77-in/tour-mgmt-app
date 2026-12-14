import { describe, expect, it } from '@jest/globals';
import {
  defaultPeriod,
  isUploadFinished,
  mergePages,
  reportFileName,
  toHex,
  uploadCounts,
  validatePeriod,
  validateStatementFile,
} from '../reconciliation';

describe('period', () => {
  it('defaults to this month up to today', () => {
    expect(defaultPeriod(new Date(2026, 11, 14))).toEqual({ from: '2026-12-01', to: '2026-12-14' });
  });

  it('needs both dates only for the report', () => {
    expect(validatePeriod({ from: '', to: '' }, false).errors).toEqual({});
    expect(Object.keys(validatePeriod({ from: '', to: '' }, true).errors)).toEqual(['from', 'to']);
  });

  it('trims, and rejects bad and reversed dates', () => {
    expect(validatePeriod({ from: ' 2026-12-01 ', to: '2026-12-02' }, true).period.from).toBe('2026-12-01');
    expect(validatePeriod({ from: '2026-02-30', to: '' }, false).errors.from).toBeDefined();
    expect(validatePeriod({ from: '2026-12-02', to: '2026-12-01' }, true).errors.to).toBeDefined();
  });

  it('names the export after the period', () => {
    expect(reportFileName({ from: '2026-12-01', to: '2026-12-07' })).toBe('reconciliation-2026-12-01-to-2026-12-07.csv');
  });
});

describe('statement upload', () => {
  const format = { maxFileBytes: 1024 };

  it('accepts a CSV within the size limit', () => {
    expect(validateStatementFile({ name: 'December.CSV', size: 1024 }, format)).toBeNull();
    expect(validateStatementFile({ name: 'a.csv', size: 9999 }, undefined)).toBeNull();
  });

  it('rejects other types, empty and large files', () => {
    expect(validateStatementFile({ name: 'a.xlsx', size: 10 }, format)).toMatch(/\.csv/);
    expect(validateStatementFile({ name: 'a.csv', size: 0 }, format)).toMatch(/empty/);
    expect(validateStatementFile({ name: 'a.csv', size: 2048 }, format)).toMatch(/2\.0 KB.*1\.0 KB/);
  });

  it('knows when processing has ended', () => {
    expect(['PENDING', 'PROCESSING'].some((status) => isUploadFinished(status as 'PENDING'))).toBe(false);
    expect((['COMPLETED', 'REJECTED', 'FAILED'] as const).every(isUploadFinished)).toBe(true);
  });

  it('summarises the lines', () => {
    expect(uploadCounts({ rows: 8, matched: 4, suggested: 1, unmatched: 3, skipped: 0 }))
      .toBe('8 rows · 4 matched · 1 suggested · 3 unmatched · 0 skipped as already imported');
  });

  it('writes a digest as hex', () => {
    expect(toHex(new Uint8Array([0, 15, 255]).buffer)).toBe('000fff');
  });
});

describe('mergePages', () => {
  it('replaces items that moved between pages', () => {
    const merged = mergePages([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'b', v: 2 }], (item) => item.id);
    expect(merged).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }]);
  });
});
