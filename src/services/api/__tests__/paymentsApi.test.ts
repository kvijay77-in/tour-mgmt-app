import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as paymentsApi from '../paymentsApi';
import { ApiError, apiClient, ok } from './mockApiClient';

jest.mock('../apiClient', () => require('./mockApiClient'));

const TOUR = 'TOT 2027';
const TOUR_PATH = '/v1/tours/TOT%202027/payments';
const onPayments = expect.objectContaining({ api: 'payments' });

describe('paymentsApi', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    apiClient.get.mockResolvedValue(ok({}));
    apiClient.post.mockResolvedValue(ok({}));
    apiClient.put.mockResolvedValue(ok({}));
  });

  it.each<[string, () => Promise<unknown>, string]>([
    ['config', () => paymentsApi.getPaymentsConfig(), '/v1/payments/config'],
    ['settings', () => paymentsApi.getPaymentSettings(), '/v1/payments/settings'],
    ['merchant', () => paymentsApi.getPaymentMerchant(), '/v1/payments/merchant'],
    ['summary', () => paymentsApi.getPaymentSummary(TOUR), `${TOUR_PATH}/summary`],
    ['order', () => paymentsApi.getPaymentOrder(TOUR, 'ord_1'), `${TOUR_PATH}/orders/ord_1`],
    ['settlement', () => paymentsApi.getSettlement('stl_1'), '/v1/payments/settlements/stl_1'],
    ['bank formats', () => paymentsApi.listBankFormats(), '/v1/payments/bank-formats'],
    ['bank upload', () => paymentsApi.getBankUpload('upl_1'), '/v1/payments/bank-uploads/upl_1'],
  ])('reads %s from the payments API', async (_name, call, path) => {
    await call();
    expect(apiClient.get).toHaveBeenCalledWith(path, onPayments);
  });

  it.each<[string, () => Promise<unknown>, string, unknown]>([
    ['settings', () => paymentsApi.updatePaymentSettings({ enabled: true }),
      '/v1/payments/settings', { enabled: true }],
    ['merchant', () => paymentsApi.updatePaymentMerchant({ displayName: 'Tour' }),
      '/v1/payments/merchant', { displayName: 'Tour' }],
    ['tour switch', () => paymentsApi.setTourPaymentsEnabled(TOUR, false),
      `${TOUR_PATH}/enabled`, { enabled: false }],
    ['bank format', () => paymentsApi.saveBankFormat('AXIS', { delimiter: ',' } as never),
      '/v1/payments/bank-formats/AXIS', { delimiter: ',' }],
  ])('updates %s', async (_name, call, path, body) => {
    await call();
    expect(apiClient.put).toHaveBeenCalledWith(path, body, onPayments);
  });

  it.each<[string, () => Promise<unknown>, string, unknown]>([
    ['cancel request', () => paymentsApi.cancelPaymentRequest(TOUR, 'ord_1', 'Mistake'),
      `${TOUR_PATH}/requests/ord_1/cancel`, { reason: 'Mistake' }],
    ['cancel without reason', () => paymentsApi.cancelPaymentRequest(TOUR, 'ord_1'),
      `${TOUR_PATH}/requests/ord_1/cancel`, {}],
    ['retry refund', () => paymentsApi.retryRefund(TOUR, 'ord_1', 'rfd_1'),
      `${TOUR_PATH}/orders/ord_1/refunds/rfd_1/retry`, undefined],
    ['resolve', () => paymentsApi.resolvePaymentException('exc_1', 'Done'),
      '/v1/payments/exceptions/exc_1/resolve', { note: 'Done' }],
    ['bank upload', () => paymentsApi.createBankUpload({ formatId: 'DEFAULT', fileName: 'a.csv', sha256: 'ab' }),
      '/v1/payments/bank-uploads', { formatId: 'DEFAULT', fileName: 'a.csv', sha256: 'ab' }],
    ['match', () => paymentsApi.matchBankLine('upl_1-0003', [{ type: 'SETTLEMENT', id: 'stl_1' }]),
      '/v1/payments/bank-lines/upl_1-0003/match', { targets: [{ type: 'SETTLEMENT', id: 'stl_1' }] }],
    ['unmatch', () => paymentsApi.unmatchBankLine('upl_1-0003'),
      '/v1/payments/bank-lines/upl_1-0003/unmatch', undefined],
    ['ignore', () => paymentsApi.ignoreBankLine('upl_1-0003', 'Vendor'),
      '/v1/payments/bank-lines/upl_1-0003/ignore', { reason: 'Vendor' }],
  ])('posts %s', async (_name, call, path, body) => {
    await call();
    expect(apiClient.post).toHaveBeenCalledWith(path, body, onPayments);
  });

  it.each<[string, (key: string) => Promise<unknown>, string]>([
    ['offline payment', (key) => paymentsApi.recordOfflinePayment(
      TOUR, { orderId: 'ord_1', method: 'CASH', reference: 'R1', paidOn: '2026-12-05' }, key,
    ), `${TOUR_PATH}/offline-payments`],
    ['requests', (key) => paymentsApi.createPaymentRequests(
      TOUR, { participants: [], title: 'Jersey', amountPaise: 100, expiresAt: '2026-12-20T00:00:00Z' }, key,
    ), `${TOUR_PATH}/requests`],
    ['refund', (key) => paymentsApi.createRefund(
      TOUR, 'ord_1', { amountPaise: 100, reason: 'Downgrade', mode: 'GATEWAY' }, key,
    ), `${TOUR_PATH}/orders/ord_1/refunds`],
  ])('sends the idempotency key with %s', async (_name, call, path) => {
    await call('key-1');
    expect(apiClient.post).toHaveBeenCalledWith(
      path,
      expect.anything(),
      expect.objectContaining({ api: 'payments', headers: { 'Idempotency-Key': 'key-1' } }),
    );
  });

  it('does not retry a refund retry', async () => {
    await paymentsApi.retryRefund(TOUR, 'ord_1', 'rfd_1');
    expect(apiClient.post).toHaveBeenCalledWith(
      `${TOUR_PATH}/orders/ord_1/refunds/rfd_1/retry`,
      undefined,
      expect.objectContaining({ api: 'payments', maxRetries: 0 }),
    );
  });

  it('does not retry a reminder', async () => {
    await paymentsApi.sendPaymentReminder(TOUR, { orderIds: ['ord_1'] });
    expect(apiClient.post).toHaveBeenCalledWith(
      `${TOUR_PATH}/reminders`,
      { orderIds: ['ord_1'] },
      expect.objectContaining({ api: 'payments', maxRetries: 0 }),
    );
  });

  it.each<[string, () => Promise<unknown>, string, Record<string, string>]>([
    ['orders', () => paymentsApi.listPaymentOrders(TOUR, { status: 'PAID', q: '', limit: 20, nextToken: undefined }),
      `${TOUR_PATH}/orders`, { status: 'PAID', limit: '20' }],
    ['exceptions', () => paymentsApi.listPaymentExceptions({ tourId: TOUR, status: 'OPEN' }),
      '/v1/payments/exceptions', { tourId: TOUR, status: 'OPEN' }],
    ['settlements', () => paymentsApi.listSettlements({ from: '2026-12-01', to: '2026-12-07' }),
      '/v1/payments/settlements', { from: '2026-12-01', to: '2026-12-07' }],
    ['bank uploads', () => paymentsApi.listBankUploads(),
      '/v1/payments/bank-uploads', {}],
    ['bank lines', () => paymentsApi.listBankLines({ uploadId: 'upl_1', status: 'SUGGESTED' }),
      '/v1/payments/bank-lines', { uploadId: 'upl_1', status: 'SUGGESTED' }],
    ['report', () => paymentsApi.getReconciliationReport('2026-12-01', '2026-12-07'),
      '/v1/payments/reconciliation/report', { from: '2026-12-01', to: '2026-12-07' }],
  ])('builds the query for %s', async (_name, call, path, params) => {
    await call();
    expect(apiClient.get).toHaveBeenCalledWith(path, expect.objectContaining({ api: 'payments', params }));
  });

  it.each<[string, () => Promise<unknown>, string, Record<string, string>]>([
    ['orders', () => paymentsApi.exportPaymentOrders(TOUR, { status: 'PAID' }),
      `${TOUR_PATH}/export`, { status: 'PAID' }],
    ['report', () => paymentsApi.exportReconciliationReport('2026-12-01', '2026-12-07'),
      '/v1/payments/reconciliation/report', { from: '2026-12-01', to: '2026-12-07', format: 'csv' }],
  ])('exports %s as CSV text', async (_name, call, path, params) => {
    apiClient.get.mockResolvedValue(ok('orderId\nord_1\n'));
    await expect(call()).resolves.toEqual({ kind: 'success', data: 'orderId\nord_1\n' });
    expect(apiClient.get).toHaveBeenCalledWith(
      path,
      expect.objectContaining({ api: 'payments', params, responseType: 'text', headers: { Accept: 'text/csv' } }),
    );
  });

  it('returns expected errors with the backend message and details', async () => {
    apiClient.post.mockRejectedValue(new ApiError('Already processed', 409, 'BANK_FILE_DUPLICATE', {
      error: { code: 'BANK_FILE_DUPLICATE', message: 'Already processed', details: { uploadId: 'upl_0' } },
    }));
    await expect(paymentsApi.createBankUpload({ formatId: 'DEFAULT', fileName: 'a.csv', sha256: 'ab' }))
      .resolves.toEqual({
        kind: 'error',
        error: { status: 409, code: 'BANK_FILE_DUPLICATE', message: 'Already processed', details: { uploadId: 'upl_0' } },
      });
  });

  it('keeps the gateway message of a retried 502', async () => {
    apiClient.post.mockRejectedValue(new ApiError('HTTP 502', 502, 'PAYMENT_GATEWAY_ERROR', {
      error: { code: 'PAYMENT_GATEWAY_ERROR', message: 'The provider call failed.' },
    }));
    const outcome = await paymentsApi.retryRefund(TOUR, 'ord_1', 'rfd_1');
    expect(outcome.kind === 'error' && outcome.error.message).toBe('The provider call failed.');
  });

  it('throws unexpected errors', async () => {
    apiClient.get.mockRejectedValue(new ApiError('HTTP 500', 500));
    await expect(paymentsApi.getPaymentsConfig()).rejects.toThrow('HTTP 500');
  });
});
