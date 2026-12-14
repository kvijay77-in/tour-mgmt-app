/**
 * Shared apiClient test double for the adapter tests. Use as
 * `jest.mock('../apiClient', () => require('./mockApiClient'))`.
 */

import { jest } from '@jest/globals';
import type { ApiResponse } from '../../../types/api';

type Call = (...args: unknown[]) => Promise<ApiResponse<unknown>>;

export class ApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public errorCode?: string,
    public responseBody?: unknown,
  ) {
    super(message);
  }
}

export const isNetworkError = (): boolean => false;

export const apiClient = {
  get: jest.fn<Call>(),
  post: jest.fn<Call>(),
  put: jest.fn<Call>(),
  delete: jest.fn<Call>(),
};

export function ok(data: unknown): ApiResponse<unknown> {
  return { success: true, data, timestamp: '2026-12-10T00:00:00Z' };
}
