/**
 * Tour API service — endpoints for tour management.
 * See docs/DataIntegrationDesign.md §2.2 and §2.4.
 */

import { apiClient, ApiError } from './apiClient';
import { Tour } from '../../types/models';
import {
  CreateTourRequest,
  ProvisionTourRequest,
  ReprovisionTourResponse,
  UpdateTourRequest,
  UpdateTourResponse,
} from '../../types/api';
import { USE_MOCK_DATA, MOCK_TOURS } from './mockData';

const TOURS_PATH = '/v1/tours';

function extractTours(payload: unknown): Tour[] {
  if (Array.isArray(payload)) return payload as Tour[];

  if (!payload || typeof payload !== 'object') return [];

  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.tours)) return record.tours as Tour[];
  if (Array.isArray(record.items)) return record.items as Tour[];
  if (Array.isArray(record.data)) return record.data as Tour[];

  if (record.data && typeof record.data === 'object') {
    const data = record.data as Record<string, unknown>;
    if (Array.isArray(data.tours)) return data.tours as Tour[];
    if (Array.isArray(data.items)) return data.items as Tour[];
  }

  return [];
}

/**
 * Get the currently active tours (GET /v1/tours/active).
 *
 * The endpoint returns a list shaped like GET /v1/tours ({ tours, count });
 * a single tour object (the pre-multi-tour response) is still accepted.
 * Uses mock data when EXPO_PUBLIC_USE_MOCK_DATA is true.
 */
export async function getActiveTours(): Promise<Tour[]> {
  if (USE_MOCK_DATA) {
    return MOCK_TOURS;
  }
  try {
    const response = await apiClient.get<unknown>(`${TOURS_PATH}/active`);
    return extractActiveTours(response.data);
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      // NO_ACTIVE_TOUR — normal when no tour is currently active
      return [];
    }
    throw error;
  }
}

/** Accept both the list response and the legacy single-tour object. */
export function extractActiveTours(payload: unknown): Tour[] {
  if (isTourObject(payload)) return [payload];
  return extractTours(payload).filter(isTourObject);
}

function isTourObject(value: unknown): value is Tour {
  return Boolean(value)
    && typeof value === 'object'
    && typeof (value as Record<string, unknown>).tourId === 'string';
}

/**
 * Get a tour by ID.
 */
export async function getTourById(tourId: string): Promise<Tour | null> {
  try {
    const response = await apiClient.get<Tour>(`${TOURS_PATH}/${encodeURIComponent(tourId)}`);
    return response.data ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * List all tours, optionally filtered by status. Cancelled tours are left out
 * unless `includeCancelled` is set (honoured for Administrators only) or the
 * status filter is CANCELLED.
 */
export async function listTours(
  status?: string,
  options: { includeCancelled?: boolean } = {},
): Promise<Tour[]> {
  const params: Record<string, string> = {};
  if (status) params.status = status;
  if (options.includeCancelled) params.includeCancelled = 'true';

  const response = await apiClient.get<unknown>(`${TOURS_PATH}`, { params });
  return extractTours(response.data);
}

/** Create a tour definition. */
export async function createTour(request: CreateTourRequest): Promise<Tour> {
  const response = await apiClient.post<Tour>(TOURS_PATH, request);
  if (!response.data) {
    throw new Error('Unexpected empty response from createTour');
  }
  return response.data;
}

/**
 * Update a tour definition, optionally provisioning it for the first time (PUT /v1/tours).
 * The tourId travels in the body, not the path. The response wraps the tour:
 * `{ tour, provisioning, provisionedTables }`.
 */
export async function updateTour(updates: UpdateTourRequest): Promise<Tour> {
  const response = await apiClient.put<UpdateTourResponse | Tour>(TOURS_PATH, updates);
  const payload = response.data;
  const tour = payload && 'tour' in payload ? payload.tour : (payload as Tour | undefined);
  if (!tour) {
    throw new Error('Unexpected empty response from updateTour');
  }
  return tour;
}

/** Re-run idempotent provisioning; creates only missing tables (PUT /v1/tours/{tourId}/provision). */
export async function reprovisionTour(tourId: string): Promise<ReprovisionTourResponse> {
  const response = await apiClient.put<ReprovisionTourResponse>(
    `${TOURS_PATH}/${encodeURIComponent(tourId)}/provision`,
    undefined,
  );
  if (!response.data?.tour) {
    throw new Error('Unexpected empty response from reprovisionTour');
  }
  return { tour: response.data.tour, provisionedTables: response.data.provisionedTables ?? [] };
}

/** Create and provision a tour in one operation. */
export async function provisionTour(request: ProvisionTourRequest): Promise<Tour> {
  const response = await apiClient.post<Tour>(TOURS_PATH, request);
  if (!response.data) {
    throw new Error('Unexpected empty response from provisionTour');
  }
  return response.data;
}
