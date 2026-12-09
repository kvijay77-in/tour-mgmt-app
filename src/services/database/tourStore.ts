/**
 * Tour store — caches the active tours (and the selected tour, which may be a
 * tour manager's non-active tour) so the app can start offline.
 * The full API payload is kept in payloadJson.
 */

import type * as SQLite from 'expo-sqlite';
import { getDatabase, withWriteTransaction } from './database';
import { Tour, TourStatus } from '../../types/models';
import { logger } from '../../utils/logger';

const TAG = 'TourStore';

async function upsertTour(db: SQLite.SQLiteDatabase, tour: Tour, syncedAt: string): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO tour
      (tourId, name, status, startDate, endDate, description, lastSyncedAt, payloadJson)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      tour.tourId,
      tour.name,
      tour.status,
      tour.startDate ?? null,
      tour.endDate ?? null,
      tour.description ?? null,
      syncedAt,
      JSON.stringify(tour),
    ],
  );
}

/**
 * Replace the cached active tours. Other cached tours are removed, except
 * `keepTourIds` (the selected tour, so a tour manager can resume it offline).
 */
export async function saveActiveTours(tours: Tour[], keepTourIds: readonly string[] = []): Promise<void> {
  const keep = [...new Set([...tours.map((tour) => tour.tourId), ...keepTourIds])];
  const syncedAt = new Date().toISOString();
  await withWriteTransaction(async (db) => {
    if (keep.length === 0) {
      await db.runAsync('DELETE FROM tour');
    } else {
      await db.runAsync(`DELETE FROM tour WHERE tourId NOT IN (${keep.map(() => '?').join(', ')})`, keep);
    }
    for (const tour of tours) {
      await upsertTour(db, tour, syncedAt);
    }
  });
}

/** Cache one tour (e.g. a tour manager's selected non-active tour). */
export async function saveCachedTour(tour: Tour): Promise<void> {
  const syncedAt = new Date().toISOString();
  await withWriteTransaction(async (db) => {
    await upsertTour(db, tour, syncedAt);
  });
}

function parseTour(payloadJson: string | null): Tour | null {
  if (!payloadJson) return null;
  try {
    return JSON.parse(payloadJson) as Tour;
  } catch (error) {
    logger.warn(TAG, 'Cached tour payload is corrupt', error);
    return null;
  }
}

/** The cached active tours (empty when none were cached yet). */
export async function getCachedActiveTours(): Promise<Tour[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ payloadJson: string | null }>(
    'SELECT payloadJson FROM tour WHERE status = ? ORDER BY startDate ASC, name ASC',
    [TourStatus.ACTIVE],
  );
  return rows.map((row) => parseTour(row.payloadJson)).filter((tour): tour is Tour => tour !== null);
}

/** One cached tour, or null when it is not on this device. */
export async function getCachedTour(tourId: string): Promise<Tour | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ payloadJson: string | null }>(
    'SELECT payloadJson FROM tour WHERE tourId = ?',
    [tourId],
  );
  return parseTour(row?.payloadJson ?? null);
}
