/**
 * Payments configuration: whether payments are configured and on, the mode and
 * the merchant name. Online-only and never cached on the device, because payment
 * state must be current. A failed load means "off" and never blocks the app.
 * See docs/design/payments.md § Payments configuration.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { isApiConfigured } from '../services/api/apiClient';
import { USE_MOCK_DATA } from '../services/api/mockData';
import { getPaymentsConfig } from '../services/api/paymentsApi';
import { Permission } from '../types/models';
import type { PaymentMode, PaymentsConfig } from '../types/payments';
import { getPaymentsAccess, NO_PAYMENTS_ACCESS, PaymentsAccess } from '../utils/paymentVisibility';
import { hasPermission } from '../utils/permissions';
import { logger } from '../utils/logger';
import { useAuth } from './AuthContext';
import { useOffline } from './OfflineContext';

const TAG = 'PaymentsConfigContext';

interface PaymentsConfigContextValue {
  isConfigured: boolean;
  enabled: boolean;
  mode: PaymentMode | null;
  merchantDisplayName: string | null;
  access: PaymentsAccess;
  refresh: () => Promise<void>;
  /** Apply values just saved; the backend may serve the old ones for up to a minute. */
  apply: (saved: Partial<PaymentsConfig>) => void;
}

const PaymentsConfigContext = createContext<PaymentsConfigContextValue>({
  isConfigured: false,
  enabled: false,
  mode: null,
  merchantDisplayName: null,
  access: NO_PAYMENTS_ACCESS,
  refresh: async () => {},
  apply: () => {},
});

export function usePaymentsConfig(): PaymentsConfigContextValue {
  return useContext(PaymentsConfigContext);
}

/** Reload the configuration whenever a payment screen comes into focus. */
export function useRefreshPaymentsConfigOnFocus(): void {
  const { refresh } = usePaymentsConfig();
  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));
}

export function PaymentsConfigProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOffline } = useOffline();
  const role = user?.userRole;
  // Read on render: reviewer routing sets the base URL before this provider mounts.
  const isConfigured = !USE_MOCK_DATA && isApiConfigured('payments');
  // Only payment staff need the configuration.
  const isNeeded = isConfigured && Boolean(role) && hasPermission(role!, Permission.VIEW_PAYMENTS);
  const [config, setConfig] = useState<PaymentsConfig | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    if (!isNeeded) return;
    const current = requestId.current + 1;
    requestId.current = current;
    let next: PaymentsConfig | null = null;
    try {
      const outcome = await getPaymentsConfig();
      if (outcome.kind === 'success') next = outcome.data;
      else logger.warn(TAG, 'Payments configuration refused', outcome.error);
    } catch (error) {
      logger.warn(TAG, 'Payments configuration unavailable', error);
    }
    if (current === requestId.current) setConfig(next);
  }, [isNeeded]);

  const apply = useCallback((saved: Partial<PaymentsConfig>) => {
    requestId.current += 1; // drop a load that started before the save
    setConfig((current) => ({ enabled: false, mode: 'MOCK', merchantDisplayName: null, ...current, ...saved }));
  }, []);

  // After sign-in, and again when the connection returns.
  useEffect(() => {
    if (!isOffline) void refresh();
  }, [isOffline, refresh]);

  const value = useMemo<PaymentsConfigContextValue>(() => {
    const current = isNeeded ? config : null;
    const enabled = current?.enabled === true;
    return {
      isConfigured,
      enabled,
      mode: current?.mode ?? null,
      merchantDisplayName: current?.merchantDisplayName ?? null,
      access: getPaymentsAccess(role, { isConfigured, enabled }),
      refresh,
      apply,
    };
  }, [apply, config, isConfigured, isNeeded, refresh, role]);

  return <PaymentsConfigContext.Provider value={value}>{children}</PaymentsConfigContext.Provider>;
}
