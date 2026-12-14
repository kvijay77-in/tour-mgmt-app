import { describe, expect, it } from '@jest/globals';
import { Permission, UserRole } from '../../types/models';
import { PIT_STOP_USER_PERMISSIONS, ROLES_MAP } from '../roles';

const rolesWith = (permission: Permission) =>
  Object.values(UserRole).filter((role) => ROLES_MAP[role].permissions.includes(permission));

describe('registration workflow permissions', () => {
  it('lets administrators and super users manage applicants', () => {
    expect(rolesWith(Permission.MANAGE_APPLICANTS).sort())
      .toEqual([UserRole.ADMINISTRATOR, UserRole.SUPER_USER].sort());
  });

  it('lets only administrators manage personal codes', () => {
    expect(rolesWith(Permission.MANAGE_PERSONAL_CODES)).toEqual([UserRole.ADMINISTRATOR]);
  });
});

describe('payment permissions', () => {
  it('lets administrators and super users view payments', () => {
    expect(rolesWith(Permission.VIEW_PAYMENTS).sort())
      .toEqual([UserRole.ADMINISTRATOR, UserRole.SUPER_USER].sort());
  });

  it.each([Permission.MANAGE_PAYMENTS, Permission.REFUND_PAYMENTS, Permission.RECONCILE_PAYMENTS])(
    'grants %s to administrators only',
    (permission) => {
      expect(rolesWith(permission)).toEqual([UserRole.ADMINISTRATOR]);
    },
  );

  it('gives pit-stop roles no payment permission', () => {
    expect(PIT_STOP_USER_PERMISSIONS.filter((permission) => permission.includes('PAYMENT'))).toEqual([]);
  });
});
