import { describe, expect, it } from '@jest/globals';
import { UserRole } from '../../types/models';
import { getPaymentsAccess, NO_PAYMENTS_ACCESS, PaymentsAccess } from '../paymentVisibility';

const ON = { isConfigured: true, enabled: true };
const OFF = { isConfigured: true, enabled: false };

const granted = (access: PaymentsAccess) =>
  Object.entries(access).filter(([, value]) => value).map(([key]) => key).sort();

describe('getPaymentsAccess', () => {
  it('gives an administrator everything while payments are on', () => {
    expect(granted(getPaymentsAccess(UserRole.ADMINISTRATOR, ON)))
      .toEqual(Object.keys(NO_PAYMENTS_ACCESS).sort());
  });

  it('gives a super user the view modules only', () => {
    expect(granted(getPaymentsAccess(UserRole.SUPER_USER, ON))).toEqual(['dashboard', 'exceptions', 'view']);
  });

  it('keeps settings, the tour switch and staff actions while payments are off', () => {
    expect(granted(getPaymentsAccess(UserRole.ADMINISTRATOR, OFF)))
      .toEqual(['manage', 'reconcile', 'refund', 'settings', 'tourSwitch', 'view']);
    expect(granted(getPaymentsAccess(UserRole.SUPER_USER, OFF))).toEqual(['view']);
  });

  it('hides everything without a payments API', () => {
    expect(getPaymentsAccess(UserRole.ADMINISTRATOR, { isConfigured: false, enabled: true }))
      .toEqual(NO_PAYMENTS_ACCESS);
  });

  it.each([UserRole.HOTEL_STAFF, UserRole.GUEST, 'PS_1_USER' as const, null, undefined])(
    'gives %s nothing',
    (role) => {
      expect(getPaymentsAccess(role, ON)).toEqual(NO_PAYMENTS_ACCESS);
    },
  );
});
