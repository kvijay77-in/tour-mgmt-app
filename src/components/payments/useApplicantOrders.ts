/**
 * Activity payment orders of the tour's applicant events, for the payment
 * status on Applicants. Loads again whenever the events are reloaded. A failure
 * leaves the status unknown and never blocks the screen.
 */

import { useEffect, useState } from 'react';
import type { EventDefinition } from '../../types/models';
import type { PaymentOrder } from '../../types/payments';
import { ordersByApplicant } from '../../utils/applicantPayments';
import { logger } from '../../utils/logger';
import { loadActivityOrders } from './loadActivityOrders';

const TAG = 'useApplicantOrders';

interface State {
  tourId: string;
  /** null when loading failed */
  orders: Map<string, PaymentOrder[]> | null;
}

/**
 * @param events Applicant events of the tour
 * @param enabled The user may view payments and is online
 */
export function useApplicantOrders(
  tourId: string | undefined,
  events: readonly EventDefinition[],
  enabled: boolean,
): { orders: Map<string, PaymentOrder[]> | null; failed: boolean } {
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    if (!enabled || !tourId || events.length === 0) return undefined;
    let current = true;
    Promise.all(events.map((event) => loadActivityOrders(tourId, { eventId: event.eventId })))
      .then((pages) => {
        if (current) setState({ tourId, orders: ordersByApplicant(pages.flat()) });
      })
      .catch((error) => {
        logger.warn(TAG, 'Payment status unavailable', error);
        if (current) setState({ tourId, orders: null });
      });
    return () => {
      current = false;
    };
  }, [tourId, events, enabled]);

  // Participant IDs repeat across tours, so another tour's orders never show.
  const loaded = enabled && state?.tourId === tourId ? state : null;
  return { orders: loaded?.orders ?? null, failed: loaded !== null && loaded.orders === null };
}
