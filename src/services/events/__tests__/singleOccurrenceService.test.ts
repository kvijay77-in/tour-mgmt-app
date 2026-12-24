import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ApiError, apiClient, ok } from '../../api/__tests__/mockApiClient';
import { createSingleOccurrence } from '../singleOccurrenceService';

jest.mock('../../api/apiClient', () => require('../../api/__tests__/mockApiClient'));
jest.mock('../../../utils/logger', () => ({ logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));

const create = () => createSingleOccurrence('TOT-2027', 'EVT-REG', '2026-12-01', '2026-12-31');

describe('createSingleOccurrence', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('creates one occurrence covering the event dates', async () => {
    apiClient.post.mockResolvedValue(ok({ occurrenceId: 'EVT-REG#2026-12-01#1' }));
    await expect(create()).resolves.toBe(true);
    expect(apiClient.post).toHaveBeenCalledWith(
      '/v1/tours/TOT-2027/events/EVT-REG/occurrences',
      { startDate: '2026-12-01', endDate: '2026-12-31', seq: 1 },
      expect.anything(),
    );
  });

  it.each(['OCCURRENCE_ALREADY_EXISTS', 'SINGLE_OCCURRENCE_EXISTS'])('treats %s as created', async (code) => {
    apiClient.post.mockRejectedValue(new ApiError('Exists', 409, code));
    await expect(create()).resolves.toBe(true);
  });

  it('reports a rejected request', async () => {
    apiClient.post.mockRejectedValue(new ApiError('No', 403, 'FORBIDDEN'));
    await expect(create()).resolves.toBe(false);
  });

  it('reports an unexpected failure instead of throwing', async () => {
    apiClient.post.mockRejectedValue(new Error('network down'));
    await expect(create()).resolves.toBe(false);
  });
});
