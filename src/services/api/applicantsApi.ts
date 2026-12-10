/**
 * Applicants API — applicants of a tour (backend APPLICANT_MANAGE). Actions on
 * applicants are activity records; see eventsApi.createApplicantRecord.
 * See docs/design/events.md § Applicants.
 */

import { apiClient } from './apiClient';
import { EventApiOutcome, run } from './eventsApi';
import type { ListApplicantsQuery, ListApplicantsResponse } from '../../types/api';
import type { Applicant } from '../../types/models';

/** Largest page the backend serves. */
export const APPLICANT_PAGE_SIZE = 100;

function applicantsPath(tourId: string): string {
  return `/v1/tours/${encodeURIComponent(tourId)}/applicants`;
}

/** One page, sorted by pre-registration number. */
export function listApplicants(
  tourId: string,
  query: ListApplicantsQuery = {},
): Promise<EventApiOutcome<ListApplicantsResponse>> {
  const params: Record<string, string> = {};
  if (query.status) params.status = query.status;
  if (query.search) params.search = query.search;
  if (query.limit) params.limit = String(query.limit);
  if (query.nextToken) params.nextToken = query.nextToken;
  return run<ListApplicantsResponse>((options) =>
    apiClient.get(applicantsPath(tourId), { ...options, params }),
  );
}

/** Every applicant of the tour, following nextToken. */
export async function listAllApplicants(tourId: string): Promise<EventApiOutcome<ListApplicantsResponse>> {
  let outcome = await listApplicants(tourId, { limit: APPLICANT_PAGE_SIZE });
  if (outcome.kind === 'error') return outcome;

  const first = outcome.data;
  const items: Applicant[] = [...first.items];
  let nextToken = first.nextToken ?? undefined;
  while (nextToken) {
    outcome = await listApplicants(tourId, { limit: APPLICANT_PAGE_SIZE, nextToken });
    if (outcome.kind === 'error') return outcome;
    items.push(...outcome.data.items);
    nextToken = outcome.data.nextToken ?? undefined;
  }
  return { kind: 'success', data: { ...first, items, count: items.length, nextToken: null } };
}

/** One applicant including the status history. */
export function getApplicant(
  tourId: string,
  preRegistrationId: string,
): Promise<EventApiOutcome<Applicant>> {
  return run<Applicant>((options) =>
    apiClient.get(`${applicantsPath(tourId)}/${encodeURIComponent(preRegistrationId)}`, options),
  );
}
