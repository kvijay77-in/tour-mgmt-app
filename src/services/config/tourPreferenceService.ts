/**
 * Tour preference — how the tour context is chosen at sign-in, per user on
 * this device (device-level setting, never sent to the backend).
 *
 * - ASK:     the user picks a tour at every sign-in (when there is a choice)
 * - LAST:    the most recently picked tour is used; updated on every switch
 * - DEFAULT: one fixed tour is used; switching for a session does not change it
 *
 * See docs/design/tour-setup.md § Tour context.
 */

import { deviceDeleteItem, deviceGetItem, deviceSetItem, toStorageKeyPart } from './deviceKeyValueStore';
import { logger } from '../../utils/logger';

const TAG = 'TourPreference';
const STORE_KEY_PREFIX = 'tour_pref';

export type TourPreferenceMode = 'ASK' | 'LAST' | 'DEFAULT';

export interface TourPreference {
  mode: TourPreferenceMode;
  /** The remembered tour (LAST / DEFAULT); null for ASK */
  tourId: string | null;
}

export const ASK_EVERY_TIME: TourPreference = { mode: 'ASK', tourId: null };

function keyFor(username: string): string {
  return `${STORE_KEY_PREFIX}.${toStorageKeyPart(username)}`;
}

function isMode(value: unknown): value is TourPreferenceMode {
  return value === 'ASK' || value === 'LAST' || value === 'DEFAULT';
}

export async function loadTourPreference(username: string): Promise<TourPreference> {
  try {
    const raw = await deviceGetItem(keyFor(username));
    if (!raw) return ASK_EVERY_TIME;
    const parsed = JSON.parse(raw) as Partial<TourPreference>;
    if (!isMode(parsed.mode)) return ASK_EVERY_TIME;
    if (parsed.mode === 'ASK') return ASK_EVERY_TIME;
    if (typeof parsed.tourId !== 'string' || parsed.tourId.length === 0) return ASK_EVERY_TIME;
    return { mode: parsed.mode, tourId: parsed.tourId };
  } catch (error) {
    logger.warn(TAG, 'Unable to read tour preference', error);
    return ASK_EVERY_TIME;
  }
}

export async function saveTourPreference(username: string, preference: TourPreference): Promise<void> {
  if (preference.mode === 'ASK' || !preference.tourId) {
    await deviceDeleteItem(keyFor(username));
    return;
  }
  await deviceSetItem(keyFor(username), JSON.stringify(preference));
}

export async function clearTourPreference(username: string): Promise<void> {
  await deviceDeleteItem(keyFor(username));
}
