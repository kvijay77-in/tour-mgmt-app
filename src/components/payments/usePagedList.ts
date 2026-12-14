/**
 * A paged payments list: loads on focus and when the filters change, adds pages
 * on request and never shows the items of other filters. Online-only.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useOffline } from '../../context/OfflineContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import type { PaymentApiOutcome } from '../../services/api/paymentsApi';
import { logger } from '../../utils/logger';
import { mergePages } from '../../utils/reconciliation';

const TAG = 'usePagedList';

interface Page<T> {
  items: T[];
  nextToken: string | null;
}

/**
 * @param fetchPage one page for the current filters; wrap it in useCallback, as a
 * new function reloads the list.
 * @param itemKey must be stable between renders.
 */
export function usePagedList<T>(
  fetchPage: (nextToken?: string) => Promise<PaymentApiOutcome<Page<T>>>,
  itemKey: (item: T) => string,
) {
  const { isOffline } = useOffline();
  const [items, setItems] = useState<T[]>([]);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const extraPages = useRef(false);

  const load = useCallback(async (token?: string) => {
    const current = requestId.current + 1;
    requestId.current = current;
    if (isOffline) {
      setIsLoading(false);
      return;
    }
    extraPages.current = Boolean(token);
    setIsLoading(true);
    setError(null);
    try {
      const outcome = await fetchPage(token);
      if (current !== requestId.current) return;
      if (outcome.kind === 'error') {
        setError(outcome.error.message);
        return;
      }
      const page = outcome.data;
      setItems((shown) => (token ? mergePages(shown, page.items, itemKey) : page.items));
      setNextToken(page.nextToken);
    } catch (err) {
      logger.error(TAG, 'Loading a payments list failed', err);
      if (current === requestId.current) setError(describeUnexpectedEventError(err));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [fetchPage, isOffline, itemKey]);

  // Never show the items of other filters while the new ones load.
  useEffect(() => {
    setItems([]);
    setNextToken(null);
    extraPages.current = false;
  }, [fetchPage]);

  // Also on return to the screen, unless that would drop further pages already shown.
  useFocusEffect(
    useCallback(() => {
      if (!extraPages.current) void load();
    }, [load]),
  );

  /** Replaces one item with the version an action returned. */
  const replace = useCallback((next: T) => {
    setItems((shown) => shown.map((item) => (itemKey(item) === itemKey(next) ? next : item)));
  }, [itemKey]);

  return { items, nextToken, isLoading, error, load, replace };
}
