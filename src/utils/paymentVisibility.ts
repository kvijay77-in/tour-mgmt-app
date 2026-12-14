/**
 * What a user may see and do in Payments. The backend enforces every rule again.
 * See docs/design/payments.md § Permissions and visibility.
 */

import { AppRole, Permission } from '../types/models';
import { hasPermission } from './permissions';

export interface PaymentsState {
  /** A payments API base URL is set and the app is not using mock data */
  isConfigured: boolean;
  /** Payments are switched on for the platform */
  enabled: boolean;
}

export interface PaymentsAccess {
  /** Order list and order details; reachable while payments are off */
  view: boolean;
  /** Modules of the Payments group */
  dashboard: boolean;
  requests: boolean;
  exceptions: boolean;
  reconciliation: boolean;
  /** Reconciliation screens, also reached from exceptions while payments are off */
  reconcile: boolean;
  /** Settings and merchant screen; reachable while payments are off */
  settings: boolean;
  /** Per-tour "Payments enabled" switch on tour setup */
  tourSwitch: boolean;
  /** Requests, offline payments, reminders and exception resolution; also while off */
  manage: boolean;
  refund: boolean;
}

export const NO_PAYMENTS_ACCESS: PaymentsAccess = {
  view: false,
  dashboard: false,
  requests: false,
  exceptions: false,
  reconciliation: false,
  reconcile: false,
  settings: false,
  tourSwitch: false,
  manage: false,
  refund: false,
};

export function getPaymentsAccess(
  role: AppRole | null | undefined,
  { isConfigured, enabled }: PaymentsState,
): PaymentsAccess {
  if (!role || !isConfigured) return NO_PAYMENTS_ACCESS;
  const can = (permission: Permission) => hasPermission(role, permission);
  const view = can(Permission.VIEW_PAYMENTS);
  const manage = can(Permission.MANAGE_PAYMENTS);
  const reconcile = can(Permission.RECONCILE_PAYMENTS);
  const inGroup = enabled && view;
  return {
    view,
    dashboard: inGroup,
    requests: inGroup && manage,
    exceptions: inGroup,
    reconciliation: inGroup && reconcile,
    reconcile,
    settings: manage,
    tourSwitch: manage,
    manage,
    refund: can(Permission.REFUND_PAYMENTS),
  };
}
