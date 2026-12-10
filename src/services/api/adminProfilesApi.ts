/**
 * Admin rider profile API — search profiles and set personal codes
 * (backend PERSONAL_CODE_MANAGE). See docs/design/rider-profile.md.
 */

import { apiClient } from './apiClient';
import { EventApiOutcome, run } from './eventsApi';
import type { SearchRiderProfilesQuery, SearchRiderProfilesResponse } from '../../types/api';
import type { AdminRiderProfileSummary } from '../../types/models';

export function searchRiderProfiles(
  query: SearchRiderProfilesQuery = {},
): Promise<EventApiOutcome<SearchRiderProfilesResponse>> {
  const params: Record<string, string> = {};
  if (query.search) params.search = query.search;
  if (query.missingPersonalCode) params.missingPersonalCode = 'true';
  if (query.tourId) params.tourId = query.tourId;
  if (query.limit) params.limit = String(query.limit);
  if (query.nextToken) params.nextToken = query.nextToken;
  return run<SearchRiderProfilesResponse>((options) =>
    apiClient.get('/v1/admin/riders/profiles', { ...options, params }),
  );
}

/** null clears the code. */
export function updatePersonalCode(
  profileId: string,
  personalCode: string | null,
): Promise<EventApiOutcome<AdminRiderProfileSummary>> {
  return run<AdminRiderProfileSummary>((options) =>
    apiClient.put(
      `/v1/admin/riders/profile/${encodeURIComponent(profileId)}/personal-code`,
      { personalCode },
      options,
    ),
  );
}
