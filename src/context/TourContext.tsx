/**
 * Tour Context — provides the selected tour (the tour context) to all
 * components.
 *
 * At sign-in, loads the active tours via the API (cached on mobile so the app
 * can start offline) and resolves the tour context:
 * - one active tour: used directly (single-tour behaviour);
 * - several: the user's remembered tour (last choice / default) is used while
 *   still valid, otherwise the user must pick one (needsSelection). For tour
 *   managers an OPEN tour counts as a further choice.
 * The provider mounts on every sign-in, so these rules run at every sign-in.
 *
 * Tour managers (ADMINISTRATOR / SUPER_USER) may also pick a PLANNING, OPEN or
 * COMPLETED tour. What can be changed then depends on the status
 * (tourSelection.ts, tourWriteGuard.ts).
 *
 * All tour-scoped API calls use the tourId from this context.
 * See docs/design/tour-setup.md § Tour context.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Tour, TourStatus } from '../types/models';
import {
  loadActiveTours,
  loadOpenTours,
  loadTour,
  OFFLINE_CACHE_ENABLED,
  OfflineDataUnavailableError,
} from '../services/offline/offlineDataService';
import { saveCachedTour } from '../services/database/tourStore';
import { ApiError, isNetworkError } from '../services/api/apiClient';
import { setGuardedTour } from '../services/api/tourWriteGuard';
import {
  ASK_EVERY_TIME,
  loadTourPreference,
  saveTourPreference,
  TourPreference,
  TourPreferenceMode,
} from '../services/config/tourPreferenceService';
import { clearPitStopContextStageNumber } from '../services/config/pitStopContextService';
import { clearRecentCheckIns } from '../services/config/recentCheckInsService';
import { canViewAllTours } from '../utils/permissions';
import {
  isTourReadOnly,
  resolveTourContext,
  TourLookup,
  tourIdsToLookUp,
} from '../utils/tourSelection';
import { useAuth } from './AuthContext';
import { logger } from '../utils/logger';

const TAG = 'TourContext';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * How the picked tour is remembered for the next sign-in.
 * KEEP_DEFAULT switches for this session only and keeps the existing default.
 */
export type TourRememberChoice = TourPreferenceMode | 'KEEP_DEFAULT';

interface TourContextValue {
  /** The selected tour (tour context), or null if none / not yet chosen */
  tour: Tour | null;
  /** The active tours offered to the user */
  activeTours: Tour[];
  /** True when the user must pick a tour before using the app */
  needsSelection: boolean;
  /** True when nothing can be changed on the selected tour */
  isReadOnly: boolean;
  /** How the tour is chosen at the next sign-in (this user, this device) */
  preference: TourPreference;
  /** True when the user can switch tour (several active tours, or a tour manager) */
  canChangeTour: boolean;
  /** True while the tours are being fetched */
  isLoading: boolean;
  /** Error message if the tour fetch failed */
  error: string | null;
  /** Re-fetch the active tours (keeps the selected tour while it is valid) */
  refresh: () => Promise<void>;
  /** Make `tour` the tour context and remember it as requested */
  selectTour: (tour: Tour, remember: TourRememberChoice) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const TourContext = createContext<TourContextValue>({
  tour: null,
  activeTours: [],
  needsSelection: false,
  isReadOnly: false,
  preference: ASK_EVERY_TIME,
  canChangeTour: false,
  isLoading: true,
  error: null,
  refresh: async () => {},
  selectTour: async () => {},
});

/**
 * Hook to access the tour context.
 */
export function useTour(): TourContextValue {
  return useContext(TourContext);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function describeLoadError(err: unknown): string {
  // Use duck-typing fallback for ApiError in case instanceof fails across module boundaries
  const isApiError = err instanceof ApiError || (err as ApiError)?.name === 'ApiError';
  if (err instanceof OfflineDataUnavailableError) {
    return 'You are offline and tour data has not been downloaded to this device yet. Connect to the internet and try again.';
  }
  if (isApiError) {
    const apiErr = err as ApiError;
    if (apiErr.errorCode === 'CONFIG_ERROR') return apiErr.message;
    if (apiErr.statusCode === 0) {
      return 'Unable to reach the server. Please check your internet connection and try again.';
    }
    if (apiErr.statusCode === 403) {
      return 'You do not have permission to access this tour. Please contact the administrator.';
    }
    return 'Failed to load the active tour. Please try again.';
  }
  if (isNetworkError(err)) {
    return 'Unable to reach the server. Please check your internet connection and try again.';
  }
  return 'An unexpected error occurred while loading tour data. Please try again.';
}

async function lookUpTour(tourId: string): Promise<TourLookup> {
  try {
    const { data } = await loadTour(tourId);
    return data ?? 'missing';
  } catch (error) {
    logger.warn(TAG, 'Unable to check remembered tour', { tourId, error });
    return 'unknown';
  }
}

/** Device-level selections that belong to the previous tour. */
async function clearTourScopedSelections(storageKey: string | null): Promise<void> {
  await clearPitStopContextStageNumber().catch(() => undefined);
  if (storageKey) await clearRecentCheckIns(storageKey).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface TourProviderProps {
  children: React.ReactNode;
}

export function TourProvider({ children }: TourProviderProps) {
  const { user } = useAuth();
  const username = user?.username ?? null;
  const isTourManager = canViewAllTours(user?.userRole);

  const [tour, setTour] = useState<Tour | null>(null);
  const [activeTours, setActiveTours] = useState<Tour[]>([]);
  const [needsSelection, setNeedsSelection] = useState(false);
  const [preference, setPreference] = useState<TourPreference>(ASK_EVERY_TIME);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tourIdRef = useRef<string | null>(null);
  tourIdRef.current = tour?.tourId ?? null;

  const fetchTours = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const savedPreference = username ? await loadTourPreference(username) : ASK_EVERY_TIME;
      const currentTourId = tourIdRef.current;
      const keep = [currentTourId, savedPreference.tourId].filter((id): id is string => Boolean(id));
      const { data: tours, fromCache } = await loadActiveTours(keep);
      // Skipped when the active list came from the cache: the server is unreachable.
      const openTours = isTourManager && !fromCache ? await loadOpenTours() : [];

      const input = { activeTours: tours, openTours, preference: savedPreference, canViewAllTours: isTourManager, currentTourId };
      const lookups: Record<string, TourLookup> = {};
      for (const tourId of tourIdsToLookUp(input)) {
        lookups[tourId] = await lookUpTour(tourId);
      }
      const resolution = resolveTourContext({ ...input, lookups });

      let nextPreference = savedPreference;
      if (resolution.resetPreference && username) {
        logger.info(TAG, 'Remembered tour is no longer available — asking again', { tourId: savedPreference.tourId });
        nextPreference = ASK_EVERY_TIME;
        await saveTourPreference(username, ASK_EVERY_TIME).catch((err: unknown) =>
          logger.warn(TAG, 'Unable to reset tour preference', err),
        );
      }

      setActiveTours(tours);
      setPreference(nextPreference);
      setTour(resolution.tour);
      setNeedsSelection(resolution.needsSelection);
      if (!resolution.tour && !resolution.needsSelection) {
        setError('No active tour found. Please contact the tour administrator.');
      }
    } catch (err) {
      logger.error(TAG, 'Failed to fetch active tours', err);
      setError(describeLoadError(err));
      // Keep the previous tour if available (offline scenario)
    } finally {
      setIsLoading(false);
    }
  }, [username, isTourManager]);

  useEffect(() => {
    fetchTours();
  }, [fetchTours]);

  const selectTour = useCallback(async (next: Tour, remember: TourRememberChoice) => {
    if (username) {
      let nextPreference: TourPreference;
      if (remember === 'KEEP_DEFAULT') nextPreference = preference;
      else if (remember === 'ASK') nextPreference = ASK_EVERY_TIME;
      else nextPreference = { mode: remember, tourId: next.tourId };
      try {
        await saveTourPreference(username, nextPreference);
        setPreference(nextPreference);
      } catch (err) {
        logger.warn(TAG, 'Unable to save tour preference', err);
      }
    }

    if (OFFLINE_CACHE_ENABLED && next.status !== TourStatus.ACTIVE) {
      // A tour manager's non-active tour: keep it on the device to resume offline.
      await saveCachedTour(next).catch((err: unknown) => logger.warn(TAG, 'Unable to cache selected tour', err));
    }

    const previousTourId = tourIdRef.current;
    if (previousTourId && previousTourId !== next.tourId) {
      await clearTourScopedSelections(username);
    }
    logger.info(TAG, 'Tour context selected', { tourId: next.tourId, remember });
    setTour(next);
    setNeedsSelection(false);
    setError(null);
  }, [username, preference]);

  const isReadOnly = isTourReadOnly(tour);

  // Keep the API write guard in step with the selected tour.
  useEffect(() => {
    setGuardedTour(tour && tour.status !== TourStatus.ACTIVE ? tour : null);
    return () => setGuardedTour(null);
  }, [tour]);

  const value = useMemo<TourContextValue>(() => ({
    tour,
    activeTours,
    needsSelection,
    isReadOnly,
    preference,
    canChangeTour: isTourManager || activeTours.length > 1,
    isLoading,
    error,
    refresh: fetchTours,
    selectTour,
  }), [tour, activeTours, needsSelection, isReadOnly, preference, isTourManager, isLoading, error, fetchTours, selectTour]);

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}
