import { describe, expect, it } from '@jest/globals';
import { Permission, UserRole } from '../../types/models';
import { ROLES_MAP } from '../roles';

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
