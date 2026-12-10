import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  listAdminIdSequenceConfigs,
  listEnabledIdSequenceConfigs,
  saveIdSequenceConfig,
  tourIdSequenceConfigId,
} from '../idSequenceApi';
import { ApiError, apiClient, ok } from './mockApiClient';

jest.mock('../apiClient', () => require('./mockApiClient'));

const FORMAT = { prefix: 'R', startAt: 1, maxValue: 999, padLength: 3 };

describe('idSequenceApi', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('reads the admin rows', async () => {
    apiClient.get.mockResolvedValue(ok({ items: [{ configId: 'DEFAULT' }], count: 1 }));
    const outcome = await listAdminIdSequenceConfigs();
    expect(apiClient.get).toHaveBeenCalledWith('/v1/admin/config/ID_SEQUENCE', expect.anything());
    expect(outcome.kind === 'success' && outcome.data).toEqual([{ configId: 'DEFAULT' }]);
  });

  it('treats "no enabled rows" as an empty list for read-only users', async () => {
    apiClient.get.mockRejectedValue(new ApiError('none', 404, 'INVALID_CONFIG_TYPE'));
    await expect(listEnabledIdSequenceConfigs()).resolves.toEqual([]);
  });

  it('URL-encodes the tour override ID', async () => {
    apiClient.put.mockResolvedValue(ok({ configId: 'TOUR#TOT-2027' }));
    const body = { config: { RIDER: FORMAT }, version: 0, enabled: true };
    await saveIdSequenceConfig(tourIdSequenceConfigId('TOT-2027'), body);
    expect(apiClient.put).toHaveBeenCalledWith(
      '/v1/admin/config/ID_SEQUENCE/TOUR%23TOT-2027',
      body,
      expect.anything(),
    );
  });

  it('reports a version conflict', async () => {
    apiClient.put.mockRejectedValue(new ApiError('stale', 409, 'CONFIG_VERSION_CONFLICT'));
    const outcome = await saveIdSequenceConfig('DEFAULT', { config: {}, version: 1, enabled: true });
    expect(outcome.kind === 'error' && outcome.error.code).toBe('CONFIG_VERSION_CONFLICT');
  });
});
