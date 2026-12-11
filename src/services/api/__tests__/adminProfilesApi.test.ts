import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { searchRiderProfiles, updatePersonalCode } from '../adminProfilesApi';
import { ApiError, apiClient, ok } from './mockApiClient';

jest.mock('../apiClient', () => require('./mockApiClient'));

describe('adminProfilesApi', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('searches with the missing-code and tour filters', async () => {
    apiClient.get.mockResolvedValue(ok({ items: [], count: 0 }));
    await searchRiderProfiles({ search: 'anu', missingPersonalCode: true, tourId: 'TOT-2027', limit: 25 });
    expect(apiClient.get).toHaveBeenCalledWith(
      '/v1/admin/riders/profiles',
      expect.objectContaining({
        params: { search: 'anu', missingPersonalCode: 'true', tourId: 'TOT-2027', limit: '25' },
      }),
    );
  });

  it('omits the missing-code filter when off', async () => {
    apiClient.get.mockResolvedValue(ok({ items: [], count: 0 }));
    await searchRiderProfiles({ missingPersonalCode: false });
    expect(apiClient.get).toHaveBeenCalledWith('/v1/admin/riders/profiles', expect.objectContaining({ params: {} }));
  });

  it('sends null to clear a personal code', async () => {
    apiClient.put.mockResolvedValue(ok({ profileId: 'p-1', personalCode: null }));
    await updatePersonalCode('p-1', null);
    expect(apiClient.put).toHaveBeenCalledWith(
      '/v1/admin/riders/profile/p-1/personal-code',
      { personalCode: null },
      expect.anything(),
    );
  });

  it('maps a duplicate code to its message', async () => {
    apiClient.put.mockRejectedValue(new ApiError('dup', 409, 'PERSONAL_CODE_ALREADY_EXISTS'));
    const outcome = await updatePersonalCode('p-1', 'AB12');
    expect(outcome.kind === 'error' && outcome.error.message).toBe('Another rider already has this personal code.');
  });
});
