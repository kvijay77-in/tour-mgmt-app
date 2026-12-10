import { describe, expect, it } from '@jest/globals';
import type { InputField } from '../../types/models';
import { buildOverrideRequest, OverrideForm, removesOverride } from '../overrideRequest';
import { formatOccurrenceLabel } from '../eventWindows';

const FORM: OverrideForm = {
  activityId: 'ACT-001',
  enabled: null,
  selfServiceOff: false,
  skipped: null,
  allowedTypeCodes: null,
  note: '',
  opensOn: '',
  closesOn: '',
  disabledInputOptions: {},
};

const FIELDS: InputField[] = [{
  key: 'addons',
  label: 'Add-ons',
  type: 'MULTI_SELECT',
  required: false,
  options: [{ value: 'SINGLE', label: 'Single room' }, { value: 'SHIRT', label: 'Shirt' }],
}];

describe('buildOverrideRequest', () => {
  it('clears blank fields and omits skipped when nothing is stored', () => {
    const request = buildOverrideRequest(FORM, undefined, FIELDS);

    expect(request).toEqual({
      activityId: 'ACT-001',
      enabled: null,
      selfServiceAllowed: null,
      allowedTypeCodes: null,
      note: null,
      opensOn: null,
      closesOn: null,
      disabledInputOptions: null,
    });
    expect(request).not.toHaveProperty('skipped');
    expect(removesOverride(request)).toBe(true);
  });

  it('sends false, never null, to clear a stored skipped value', () => {
    const request = buildOverrideRequest(FORM, { activityId: 'ACT-001', skipped: true }, []);

    expect(request.skipped).toBe(false);
    expect(removesOverride(request)).toBe(false);
  });

  it('sends the switched-off self-service, window and options', () => {
    const request = buildOverrideRequest({
      ...FORM,
      selfServiceOff: true,
      opensOn: ' 2026-02-02 ',
      note: ' full ',
      disabledInputOptions: { addons: ['SINGLE', 'GONE'], removed: ['X'] },
    }, undefined, FIELDS);

    expect(request).toMatchObject({
      selfServiceAllowed: false,
      opensOn: '2026-02-02',
      closesOn: null,
      note: 'full',
      disabledInputOptions: { addons: ['SINGLE'] },
    });
    expect(removesOverride(request)).toBe(false);
  });
});

describe('formatOccurrenceLabel', () => {
  it('shows a range only for multi-day occurrences', () => {
    expect(formatOccurrenceLabel({ date: '2026-02-01', seq: 1 })).toBe('2026-02-01 #1');
    expect(formatOccurrenceLabel({
      date: '2026-02-01', startDate: '2026-02-01', endDate: '2026-02-05', seq: 2,
    })).toBe('2026-02-01 to 2026-02-05 #2');
  });
});
