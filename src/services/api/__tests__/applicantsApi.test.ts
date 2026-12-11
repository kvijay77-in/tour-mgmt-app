import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getApplicant, listAllApplicants, listApplicants, runApplicantAction } from '../applicantsApi';
import type { ApplicantAction } from '../../../utils/applicantActions';
import { ApplicantStatus } from '../../../types/models';
import { ApiError, apiClient, ok } from './mockApiClient';

jest.mock('../apiClient', () => require('./mockApiClient'));

const page = (ids: string[], nextToken: string | null) => ok({
  tourId: 'TOT-2027',
  items: ids.map((preRegistrationId) => ({ preRegistrationId })),
  count: ids.length,
  total: 3,
  statusCounts: { PRE_REGISTERED: 3 },
  nextToken,
});

describe('applicantsApi', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('sends only the supplied filters', async () => {
    apiClient.get.mockResolvedValue(page(['P1'], null));
    await listApplicants('TOT 2027', { status: undefined, search: 'ravi', limit: 20 });
    expect(apiClient.get).toHaveBeenCalledWith(
      '/v1/tours/TOT%202027/applicants',
      expect.objectContaining({ params: { search: 'ravi', limit: '20' } }),
    );
  });

  it('follows nextToken to load every applicant', async () => {
    apiClient.get
      .mockResolvedValueOnce(page(['P1', 'P2'], 'next'))
      .mockResolvedValueOnce(page(['P3'], null));
    const outcome = await listAllApplicants('TOT-2027');
    expect(outcome.kind === 'success' && outcome.data.items.map((item) => item.preRegistrationId))
      .toEqual(['P1', 'P2', 'P3']);
    expect(apiClient.get).toHaveBeenLastCalledWith(
      '/v1/tours/TOT-2027/applicants',
      expect.objectContaining({ params: { limit: '100', nextToken: 'next' } }),
    );
  });

  it('returns expected errors as outcomes', async () => {
    apiClient.get.mockRejectedValue(new ApiError('HTTP 404', 404, 'APPLICANT_NOT_FOUND'));
    const outcome = await getApplicant('TOT-2027', 'P9');
    expect(outcome).toEqual({
      kind: 'error',
      error: expect.objectContaining({ code: 'APPLICANT_NOT_FOUND', message: 'Applicant not found.' }),
    });
    expect(apiClient.get).toHaveBeenCalledWith('/v1/tours/TOT-2027/applicants/P9', expect.anything());
  });

  it('throws unexpected errors', async () => {
    apiClient.get.mockRejectedValue(new ApiError('HTTP 500', 500));
    await expect(listApplicants('TOT-2027')).rejects.toThrow('HTTP 500');
  });

  it('records an action per applicant in order and keeps going after a failure', async () => {
    const action: ApplicantAction = {
      key: 'EVT-REG|ACT-007',
      kind: 'allocate',
      label: 'Allocate',
      eventId: 'EVT-REG',
      occurrenceId: 'EVT-REG#2026-02-01#1',
      activityId: 'ACT-007',
      targetStatus: ApplicantStatus.REGISTERED,
      eligibleStatuses: [ApplicantStatus.TOUR_FEE_PAID],
    };
    apiClient.post
      .mockRejectedValueOnce(new ApiError('HTTP 409', 409, 'RIDER_ID_TAKEN'))
      .mockResolvedValueOnce(ok({ participant: { riderId: 'R2' } }));

    const results = await runApplicantAction('TOT-2027', action, ['P1', 'P2']);

    expect(results).toEqual([
      { preRegistrationId: 'P1', ok: false, message: 'That Rider ID is already in use.' },
      { preRegistrationId: 'P2', ok: true, riderId: 'R2' },
    ]);
    const bodies = apiClient.post.mock.calls.map((call) => call[1] as Record<string, unknown>);
    expect(bodies.map((body) => body.participantId)).toEqual(['P1', 'P2']);
    expect(bodies[0]).toMatchObject({ activityId: 'ACT-007', method: 'MANUAL' });
    expect(bodies[0]).not.toHaveProperty('manualRiderId');
    expect(bodies[0]).not.toHaveProperty('decision');
  });
});
