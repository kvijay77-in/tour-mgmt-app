import { describe, expect, it } from '@jest/globals';
import type { PaymentMerchant, PaymentSettings } from '../../types/payments';
import {
  merchantChanges,
  toMerchantDraft,
  toTuningDraft,
  tuningChanges,
  validateMerchantDraft,
  validateTuningDraft,
  type MerchantDraft,
  type TuningDraft,
} from '../paymentSettingsForm';

const settings = {
  maxAmountPaise: 50000000,
  sessionTtlMinutes: 15,
  pollIntervalMinutes: 5,
  settlementFetchHourIst: 10,
} as PaymentSettings;

const merchant: PaymentMerchant = {
  merchantId: null,
  displayName: 'Cycling Tour',
  payeeVpa: null,
  settlementAccountMasked: null,
  provider: null,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  credentials: { provider: 'mock', mode: 'MOCK', configured: true, missing: [] },
};

describe('tuning form', () => {
  const draft = toTuningDraft(settings);

  it('shows the maximum amount in rupees and reports no change', () => {
    expect(draft.maxAmount).toBe('5,00,000.00');
    expect(validateTuningDraft(draft)).toEqual({});
    expect(tuningChanges(draft, settings)).toEqual({});
  });

  it('sends only the changed values, in paise', () => {
    expect(tuningChanges({ ...draft, maxAmount: '25000', settlementFetchHourIst: '0' }, settings))
      .toEqual({ maxAmountPaise: 2500000, settlementFetchHourIst: 0 });
  });

  it.each<[keyof TuningDraft, string]>([
    ['maxAmount', '0.99'],
    ['maxAmount', 'abc'],
    ['sessionTtlMinutes', '0'],
    ['sessionTtlMinutes', '1.5'],
    ['pollIntervalMinutes', ''],
    ['settlementFetchHourIst', '24'],
    ['settlementFetchHourIst', '-1'],
  ])('rejects %s "%s"', (key, value) => {
    expect(Object.keys(validateTuningDraft({ ...draft, [key]: value }))).toEqual([key]);
  });
});

describe('merchant form', () => {
  const draft = toMerchantDraft(merchant);

  it('accepts unset fields and reports no change', () => {
    expect(validateMerchantDraft(draft, merchant)).toEqual({});
    expect(merchantChanges(draft, merchant)).toEqual({});
  });

  it('sends only the changed values, trimmed', () => {
    const next = {
      ...draft,
      payeeVpa: ' cyclingtour@okaxis ',
      settlementAccountMasked: 'XXXXXX4321',
      contactPhone: '+919800000000',
    };
    expect(validateMerchantDraft(next, merchant)).toEqual({});
    expect(merchantChanges(next, merchant)).toEqual({
      payeeVpa: 'cyclingtour@okaxis',
      settlementAccountMasked: 'XXXXXX4321',
      contactPhone: '+919800000000',
    });
  });

  it('does not allow a saved value to be removed', () => {
    expect(Object.keys(validateMerchantDraft({ ...draft, displayName: ' ' }, merchant))).toEqual(['displayName']);
  });

  it.each<[keyof MerchantDraft, string]>([
    ['payeeVpa', 'cyclingtour'],
    ['settlementAccountMasked', '123456789'],
    ['provider', 'Example Pay'],
    ['contactEmail', 'asha@example'],
    ['contactPhone', '12ab'],
    ['merchantId', 'M'.repeat(101)],
  ])('rejects %s "%s"', (key, value) => {
    expect(Object.keys(validateMerchantDraft({ ...draft, [key]: value }, merchant))).toEqual([key]);
  });
});
