/** All activity payment orders of a tour that match an event or a participant. */

import { listPaymentOrders } from '../../services/api/paymentsApi';
import type { PaymentOrder } from '../../types/payments';

const PAGE_SIZE = 100;

export async function loadActivityOrders(
  tourId: string,
  filter: { eventId?: string; participantId?: string },
): Promise<PaymentOrder[]> {
  const orders: PaymentOrder[] = [];
  let nextToken: string | undefined;
  do {
    const outcome = await listPaymentOrders(tourId, { ...filter, purpose: 'ACTIVITY', limit: PAGE_SIZE, nextToken });
    if (outcome.kind === 'error') throw new Error(`${outcome.error.code} ${outcome.error.message}`);
    orders.push(...outcome.data.orders);
    nextToken = outcome.data.nextToken ?? undefined;
  } while (nextToken);
  return orders;
}
