/**
 * Current payment status of the orders behind payment records, so a refund or
 * reversal shows on the event dashboards. Loads when the screen comes into
 * focus, on a manual refresh and when a new payment record appears; never on
 * the progress poll. Orders it cannot tell about show as Paid.
 */

import { useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig } from '../../context/PaymentsConfigContext';
import type { PaymentDisplayStatus } from '../../types/payments';
import { logger } from '../../utils/logger';
import { recordPaymentStatus } from '../../utils/paymentPresentation';
import { loadActivityOrders } from './loadActivityOrders';

const TAG = 'useRecordPaymentStatuses';
const NONE: ReadonlyMap<string, PaymentDisplayStatus> = new Map();

interface Options {
  tourId: string | undefined;
  /** The event of a dashboard, or the participant of a progress screen */
  eventId?: string;
  participantId?: string;
  /** Order IDs of the payment records shown; nothing is loaded without one */
  orderIds: readonly string[];
  /** Changes on each manual refresh */
  refreshCount: number;
}

export function useRecordPaymentStatuses({
  tourId,
  eventId,
  participantId,
  orderIds,
  refreshCount,
}: Options): ReadonlyMap<string, PaymentDisplayStatus> {
  const { access } = usePaymentsConfig();
  const { isOffline } = useOffline();
  const isFocused = useIsFocused();
  const [statuses, setStatuses] = useState(NONE);
  const recordKey = [...new Set(orderIds)].sort().join();
  const active = access.view && !isOffline && Boolean(tourId) && recordKey !== '';

  useEffect(() => {
    if (!active || !isFocused || !tourId) return undefined;
    let current = true;
    loadActivityOrders(tourId, { eventId, participantId })
      .then((orders) => {
        if (current) setStatuses(new Map(orders.map((order) => [order.orderId, recordPaymentStatus(order)])));
      })
      .catch((error) => {
        logger.warn(TAG, 'Payment status unavailable', error);
        if (current) setStatuses(NONE);
      });
    return () => {
      current = false;
    };
  }, [active, isFocused, tourId, eventId, participantId, recordKey, refreshCount]);

  return active ? statuses : NONE;
}
