import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { apiClient, setApiBaseUrl } from '../apiClient';
import { setGuardedTour } from '../tourWriteGuard';

jest.mock('../../sync/clockSkew', () => ({ recordServerTime: jest.fn() }));
jest.mock('../../../utils/logger', () => ({
  logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const fetchMock = jest.fn<typeof fetch>();
const originalFetch = global.fetch;

function response(status: number, body: unknown, text = ''): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    json: async () => body,
    text: async () => text,
  } as unknown as Response;
}

const success = response(200, { success: true, data: {} });
const calledUrl = (call = 0) => fetchMock.mock.calls[call][0];
const sentHeaders = (call = 0) => fetchMock.mock.calls[call][1]?.headers as Record<string, string>;

describe('apiClient named base URLs', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(success);
    global.fetch = fetchMock;
    setApiBaseUrl('https://main.example.com/dev/');
    setApiBaseUrl('https://pay.example.com/dev/', 'payments');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setGuardedTour(null);
    jest.useRealTimers();
  });

  it('uses the main URL unless the payments API is named', async () => {
    await apiClient.get('/v1/tours');
    await apiClient.get('/v1/payments/config', { api: 'payments' });
    expect(calledUrl(0)).toBe('https://main.example.com/dev/v1/tours');
    expect(calledUrl(1)).toBe('https://pay.example.com/dev/v1/payments/config');
  });

  it('reports which base URL is missing without calling the network', async () => {
    setApiBaseUrl('', 'payments');
    await expect(apiClient.get('/v1/payments/config', { api: 'payments' })).rejects.toMatchObject({
      errorCode: 'CONFIG_ERROR',
      message: expect.stringContaining('EXPO_PUBLIC_PAYMENTS_API_BASE_URL'),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the idempotency key across retries', async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValueOnce(response(500, null));
    const pending = apiClient.post('/v1/tours/T1/payments/requests', {}, {
      api: 'payments',
      headers: { 'Idempotency-Key': 'key-1' },
    });
    await jest.advanceTimersByTimeAsync(2_000);
    await pending;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentHeaders(0)['Idempotency-Key']).toBe('key-1');
    expect(sentHeaders(1)['Idempotency-Key']).toBe('key-1');
  });

  it('returns a successful text body as data', async () => {
    fetchMock.mockResolvedValue(response(200, null, 'orderId\nord_1\n'));
    const result = await apiClient.get<string>('/v1/tours/T1/payments/export', {
      api: 'payments',
      responseType: 'text',
    });
    expect(result.data).toBe('orderId\nord_1\n');
  });

  it('reads errors of a text request from the JSON envelope', async () => {
    fetchMock.mockResolvedValue(response(403, { error: { code: 'FORBIDDEN', message: 'No access' } }));
    await expect(apiClient.get('/v1/tours/T1/payments/export', { api: 'payments', responseType: 'text' }))
      .rejects.toMatchObject({ statusCode: 403, errorCode: 'FORBIDDEN', message: 'No access' });
  });

  it('applies the tour write guard to the main API only', async () => {
    setGuardedTour({ tourId: 'T1', status: 'COMPLETED' });
    await expect(apiClient.post('/v1/tours/T1/events', {})).rejects.toMatchObject({ errorCode: 'TOUR_READ_ONLY' });
    await apiClient.post('/v1/tours/T1/payments/requests', {}, { api: 'payments' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calledUrl()).toBe('https://pay.example.com/dev/v1/tours/T1/payments/requests');
  });
});
