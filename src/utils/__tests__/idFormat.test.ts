import { describe, expect, it } from '@jest/globals';
import {
  BUILT_IN_ID_FORMATS,
  formatId,
  fromIdFormatDraft,
  nextIdPreview,
  resolveIdFormats,
  toIdFormatDraft,
  validateIdFormat,
  validateIdFormats,
} from '../idFormat';

const RIDER = { prefix: 'R', startAt: 1, maxValue: 99, padLength: 3 };

describe('formatId', () => {
  it('pads only when a width is set', () => {
    expect(formatId(RIDER, 7)).toBe('R007');
    expect(formatId({ prefix: 'P', padLength: 0 }, 7)).toBe('P7');
  });
});

describe('resolveIdFormats', () => {
  it('takes the override per kind over the default', () => {
    const resolved = resolveIdFormats(null, { RIDER }, null);
    expect(resolved.RIDER).toEqual(RIDER);
    expect(resolved.PRE_REGISTRATION).toEqual(BUILT_IN_ID_FORMATS.PRE_REGISTRATION);
  });

  it('prefers the copy locked on the tour over a later override', () => {
    const locked = { RIDER };
    const override = { RIDER: { ...RIDER, prefix: 'X' } };
    expect(resolveIdFormats(locked, override, null).RIDER.prefix).toBe('R');
  });
});

describe('nextIdPreview', () => {
  it('adds the issued count to the start number', () => {
    expect(nextIdPreview(RIDER, 0)).toBe('R001');
    expect(nextIdPreview(RIDER, 4)).toBe('R005');
  });

  it('returns null once the maximum is used up', () => {
    expect(nextIdPreview(RIDER, 99)).toBeNull();
  });
});

describe('validateIdFormat', () => {
  it('accepts a valid format', () => {
    expect(validateIdFormat(RIDER)).toBeNull();
  });

  it.each([
    { prefix: '' },
    { prefix: 'ABCDE' },
    { prefix: 'r' },
    { startAt: 0 },
    { startAt: Number.NaN },
    { maxValue: 0 },
    { maxValue: 1000000 },
    { padLength: 7 },
  ])('rejects %o', (patch) => {
    expect(validateIdFormat({ ...RIDER, ...patch })).not.toBeNull();
  });
});

describe('editor drafts', () => {
  it('round-trips a format and upper-cases the prefix', () => {
    expect(fromIdFormatDraft(toIdFormatDraft(RIDER))).toEqual(RIDER);
    expect(fromIdFormatDraft({ ...toIdFormatDraft(RIDER), prefix: 'rr' }).prefix).toBe('RR');
  });

  it('treats blank or non-digit numbers as invalid', () => {
    expect(fromIdFormatDraft({ ...toIdFormatDraft(RIDER), startAt: '' }).startAt).toBeNaN();
    expect(fromIdFormatDraft({ ...toIdFormatDraft(RIDER), maxValue: '1e3' }).maxValue).toBeNaN();
  });
});

describe('validateIdFormats', () => {
  it('requires the two prefixes to differ', () => {
    expect(validateIdFormats(BUILT_IN_ID_FORMATS)).toBeNull();
    expect(validateIdFormats({ ...BUILT_IN_ID_FORMATS, RIDER: { ...RIDER, prefix: 'P' } }))
      .toMatch(/prefixes must differ/);
  });
});
