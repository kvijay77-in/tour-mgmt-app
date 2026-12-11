import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createApplicantRecord, createOccurrence, listOccurrences, upsertActivityOverride } from '../eventsApi';
import { ApiError, apiClient, ok } from './mockApiClient';

jest.mock('../apiClient', () => require('./mockApiClient'));

const OCCURRENCE_ID = 'EVT-REG#2026-12-01#1';
const RECORDS_PATH = '/v1/tours/TOT-2027/events/EVT-REG/occurrences/EVT-REG%232026-12-01%231/records';

describe('eventsApi applicant support', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('filters occurrences by the day they cover', async () => {
    apiClient.get.mockResolvedValue(ok({ items: [] }));
    await listOccurrences('TOT-2027', 'EVT-REG', { activeOn: '2026-12-10' });
    expect(apiClient.get).toHaveBeenCalledWith(
      '/v1/tours/TOT-2027/events/EVT-REG/occurrences',
      expect.objectContaining({ params: { activeOn: '2026-12-10' } }),
    );
  });

  it('creates an occurrence with a date window', async () => {
    apiClient.post.mockResolvedValue(ok({ occurrenceId: OCCURRENCE_ID }));
    const body = { startDate: '2026-12-01', endDate: '2026-12-31', seq: 1 };
    await createOccurrence('TOT-2027', 'EVT-REG', body);
    expect(apiClient.post).toHaveBeenCalledWith(
      '/v1/tours/TOT-2027/events/EVT-REG/occurrences',
      body,
      expect.anything(),
    );
  });

  it('posts a staff applicant record', async () => {
    apiClient.post.mockResolvedValue(ok({ participantId: 'P4' }));
    const body = {
      activityId: 'ACT-002',
      participantId: 'P4',
      method: 'MANUAL' as const,
      timestamp: '2026-12-10T10:00:00Z',
      decision: 'CONFIRM',
    };
    await createApplicantRecord('TOT-2027', 'EVT-REG', OCCURRENCE_ID, body);
    expect(apiClient.post).toHaveBeenCalledWith(RECORDS_PATH, body, expect.anything());
  });

  it.each([
    [422, 'INVALID_INPUT', 'Pick a jersey size.'],
    [409, 'ACTIVITY_WINDOW_CLOSED', 'Window closed on 2026-12-05.'],
  ])('returns %s %s as an outcome with the server message', async (status, code, message) => {
    apiClient.post.mockRejectedValue(new ApiError(message, status, code));
    const outcome = await createApplicantRecord('TOT-2027', 'EVT-REG', OCCURRENCE_ID, {
      activityId: 'ACT-002', participantId: 'P4', method: 'MANUAL', timestamp: '2026-12-10T10:00:00Z',
    });
    expect(outcome).toEqual({ kind: 'error', error: expect.objectContaining({ status, code, message }) });
  });

  it('keeps explicit nulls in an override upsert so they clear', async () => {
    apiClient.put.mockResolvedValue(ok({ items: [] }));
    const body = { activityId: 'ACT-002', opensOn: null, closesOn: null, disabledInputOptions: null };
    await upsertActivityOverride('TOT-2027', 'EVT-REG', OCCURRENCE_ID, body);
    expect(apiClient.put).toHaveBeenCalledWith(expect.stringContaining('/activity-overrides'), body, expect.anything());
  });
});
