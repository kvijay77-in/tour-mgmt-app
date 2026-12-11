/**
 * ID format configuration (AppConfig ID_SEQUENCE). Administrators read and
 * write through the admin API; others can only read the enabled rows.
 * See docs/design/tour-setup.md.
 */

import { apiClient } from './apiClient';
import { listAppConfigs } from './configApi';
import { EventApiOutcome, extractItems, run } from './eventsApi';
import type { AppConfigItem } from '../../types/config';
import type { IdSequenceConfig } from '../../types/models';

export const ID_SEQUENCE_CONFIG_TYPE = 'ID_SEQUENCE';
export const DEFAULT_ID_SEQUENCE_CONFIG_ID = 'DEFAULT';

export type IdSequenceConfigItem = AppConfigItem<IdSequenceConfig>;

export function tourIdSequenceConfigId(tourId: string): string {
  return `TOUR#${tourId}`;
}

/** All rows including disabled ones (Administrator only). */
export function listAdminIdSequenceConfigs(): Promise<EventApiOutcome<IdSequenceConfigItem[]>> {
  return run<unknown, IdSequenceConfigItem[]>(
    (options) => apiClient.get(`/v1/admin/config/${ID_SEQUENCE_CONFIG_TYPE}`, options),
    extractItems,
  );
}

/** Enabled rows only, readable by any signed-in staff user. */
export async function listEnabledIdSequenceConfigs(): Promise<IdSequenceConfigItem[]> {
  const items = await listAppConfigs([ID_SEQUENCE_CONFIG_TYPE]);
  return items as IdSequenceConfigItem[];
}

export function saveIdSequenceConfig(
  configId: string,
  body: { config: IdSequenceConfig; version: number; enabled: boolean; description?: string },
): Promise<EventApiOutcome<IdSequenceConfigItem>> {
  return run<IdSequenceConfigItem>((options) =>
    apiClient.put(
      `/v1/admin/config/${ID_SEQUENCE_CONFIG_TYPE}/${encodeURIComponent(configId)}`,
      body,
      options,
    ),
  );
}

export interface TourIdSequenceRows {
  defaultRow?: IdSequenceConfigItem;
  tourRow?: IdSequenceConfigItem;
}

/**
 * The DEFAULT row and the tour's override. Administrators also see disabled
 * rows, which the backend still applies. Throws when they cannot be read.
 */
export async function getTourIdSequenceRows(
  tourId: string,
  isAdministrator: boolean,
): Promise<TourIdSequenceRows> {
  let items: IdSequenceConfigItem[];
  if (isAdministrator) {
    const outcome = await listAdminIdSequenceConfigs();
    if (outcome.kind === 'error') throw new Error(outcome.error.message);
    items = outcome.data;
  } else {
    items = await listEnabledIdSequenceConfigs();
  }
  return {
    defaultRow: items.find((item) => item.configId === DEFAULT_ID_SEQUENCE_CONFIG_ID),
    tourRow: items.find((item) => item.configId === tourIdSequenceConfigId(tourId)),
  };
}
