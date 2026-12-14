/**
 * Payments API — management endpoints of the Payments Mgmt API (its own base URL).
 * Expected errors are returned as outcomes with the backend message; network,
 * other 5xx and malformed responses throw. Writes that take an idempotencyKey
 * must get the same key on every retry of one confirmed action.
 * See the backend API reference § Payments.
 */

import { apiClient, ApiError, RequestOptions } from './apiClient';
import type { ApiResponse } from '../../types/api';
import type {
  BankFormat,
  BankFormatDefinition,
  BankLine,
  BankLinePage,
  BankLineQuery,
  BankMatchTarget,
  BankUpload,
  BankUploadPage,
  CreateBankUploadRequest,
  CreateBankUploadResult,
  CreatePaymentRequestsRequest,
  CreateRefundRequest,
  PageQuery,
  PaymentException,
  PaymentExceptionPage,
  PaymentExceptionQuery,
  PaymentMerchant,
  PaymentMerchantFields,
  PaymentOrder,
  PaymentOrderDetail,
  PaymentOrderFilters,
  PaymentOrderPage,
  PaymentOrderQuery,
  PaymentRefund,
  PaymentReminderRequest,
  PaymentReminderResult,
  PaymentsConfig,
  PaymentSettings,
  PaymentSummary,
  ReconciliationPaymentReport,
  RecordOfflinePaymentRequest,
  RefundResult,
  SettlementDetail,
  SettlementPage,
  SettlementQuery,
  UpdatePaymentSettingsRequest,
} from '../../types/payments';

export interface PaymentApiError {
  status: number;
  code: string;
  message: string;
  /** e.g. uploadId for BANK_FILE_DUPLICATE, participants for PARTICIPANT_NOT_FOUND */
  details?: Record<string, unknown>;
}

export type PaymentApiOutcome<T> =
  | { kind: 'success'; data: T }
  | { kind: 'error'; error: PaymentApiError };

const EXPECTED_STATUSES = new Set([400, 403, 404, 409, 422]);

/** Gateway failures carry a message the user needs, although the status is 429 or 5xx. */
const EXPECTED_CODES = new Set([
  'PAYMENT_GATEWAY_ERROR',
  'PAYMENT_PROVIDER_NOT_CONFIGURED',
  'PAYMENT_RATE_LIMITED',
]);

function isExpectedPaymentError(error: ApiError): boolean {
  return EXPECTED_STATUSES.has(error.statusCode) || EXPECTED_CODES.has(error.errorCode ?? '');
}

function toPaymentApiError(error: ApiError): PaymentApiError {
  // Retried statuses lose the server message on the ApiError, so read the body.
  const body = (error.responseBody as ApiResponse<unknown> | null | undefined)?.error;
  const fallback = error.message.startsWith('HTTP ') ? 'The request could not be completed.' : error.message;
  return {
    status: error.statusCode,
    code: error.errorCode ?? '',
    message: body?.message || fallback,
    details: body?.details,
  };
}

async function run<T>(send: (options: RequestOptions) => Promise<ApiResponse<T>>): Promise<PaymentApiOutcome<T>> {
  try {
    const response = await send({ api: 'payments', isExpectedError: isExpectedPaymentError });
    if (response?.data === undefined || response.data === null) {
      throw new Error('Unexpected empty response from payments API');
    }
    return { kind: 'success', data: response.data };
  } catch (error) {
    if (error instanceof ApiError && isExpectedPaymentError(error)) {
      return { kind: 'error', error: toPaymentApiError(error) };
    }
    throw error;
  }
}

const enc = encodeURIComponent;

/** Query parameters without unset or empty values. */
function toParams(query: object): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params[key] = String(value);
  }
  return params;
}

function get<T>(path: string, query: object = {}): Promise<PaymentApiOutcome<T>> {
  return run<T>((options) => apiClient.get(path, { ...options, params: toParams(query) }));
}

function getCsv(path: string, query: object): Promise<PaymentApiOutcome<string>> {
  return run<string>((options) =>
    apiClient.get(path, {
      ...options,
      params: toParams(query),
      headers: { Accept: 'text/csv' },
      responseType: 'text',
    }),
  );
}

function post<T>(path: string, body?: unknown, extra: RequestOptions = {}): Promise<PaymentApiOutcome<T>> {
  return run<T>((options) => apiClient.post(path, body, { ...options, ...extra }));
}

function put<T>(path: string, body: unknown): Promise<PaymentApiOutcome<T>> {
  return run<T>((options) => apiClient.put(path, body, options));
}

function idempotent(idempotencyKey: string): RequestOptions {
  return { headers: { 'Idempotency-Key': idempotencyKey } };
}

function tourPaymentsPath(tourId: string): string {
  return `/v1/tours/${enc(tourId)}/payments`;
}

function orderPath(tourId: string, orderId: string): string {
  return `${tourPaymentsPath(tourId)}/orders/${enc(orderId)}`;
}

const PAYMENTS = '/v1/payments';

// ---------------------------------------------------------------------------
// Configuration, settings and merchant
// ---------------------------------------------------------------------------

export function getPaymentsConfig(): Promise<PaymentApiOutcome<PaymentsConfig>> {
  return get(`${PAYMENTS}/config`);
}

export function getPaymentSettings(): Promise<PaymentApiOutcome<PaymentSettings>> {
  return get(`${PAYMENTS}/settings`);
}

export function updatePaymentSettings(
  body: UpdatePaymentSettingsRequest,
): Promise<PaymentApiOutcome<PaymentSettings>> {
  return put(`${PAYMENTS}/settings`, body);
}

export function getPaymentMerchant(): Promise<PaymentApiOutcome<PaymentMerchant>> {
  return get(`${PAYMENTS}/merchant`);
}

export function updatePaymentMerchant(body: PaymentMerchantFields): Promise<PaymentApiOutcome<PaymentMerchant>> {
  return put(`${PAYMENTS}/merchant`, body);
}

export function setTourPaymentsEnabled(
  tourId: string,
  enabled: boolean,
): Promise<PaymentApiOutcome<{ tourId: string; paymentsEnabled: boolean }>> {
  return put(`${tourPaymentsPath(tourId)}/enabled`, { enabled });
}

// ---------------------------------------------------------------------------
// Summary and orders
// ---------------------------------------------------------------------------

export function getPaymentSummary(tourId: string): Promise<PaymentApiOutcome<PaymentSummary>> {
  return get(`${tourPaymentsPath(tourId)}/summary`);
}

export function listPaymentOrders(
  tourId: string,
  query: PaymentOrderQuery = {},
): Promise<PaymentApiOutcome<PaymentOrderPage>> {
  return get(`${tourPaymentsPath(tourId)}/orders`, query);
}

export function getPaymentOrder(
  tourId: string,
  orderId: string,
): Promise<PaymentApiOutcome<{ order: PaymentOrderDetail }>> {
  return get(orderPath(tourId, orderId));
}

/** CSV text; amounts in it are in rupees. */
export function exportPaymentOrders(
  tourId: string,
  filters: PaymentOrderFilters = {},
): Promise<PaymentApiOutcome<string>> {
  return getCsv(`${tourPaymentsPath(tourId)}/export`, filters);
}

// ---------------------------------------------------------------------------
// Offline payments, requests, reminders and refunds
// ---------------------------------------------------------------------------

export function recordOfflinePayment(
  tourId: string,
  body: RecordOfflinePaymentRequest,
  idempotencyKey: string,
): Promise<PaymentApiOutcome<{ order: PaymentOrder }>> {
  return post(`${tourPaymentsPath(tourId)}/offline-payments`, body, idempotent(idempotencyKey));
}

export function createPaymentRequests(
  tourId: string,
  body: CreatePaymentRequestsRequest,
  idempotencyKey: string,
): Promise<PaymentApiOutcome<{ orders: PaymentOrder[] }>> {
  // A large batch is written one order at a time, so it gets longer to answer.
  return post(`${tourPaymentsPath(tourId)}/requests`, body, { ...idempotent(idempotencyKey), timeoutMs: 30_000 });
}

export function cancelPaymentRequest(
  tourId: string,
  orderId: string,
  reason?: string,
): Promise<PaymentApiOutcome<{ order: PaymentOrder }>> {
  return post(`${tourPaymentsPath(tourId)}/requests/${enc(orderId)}/cancel`, reason ? { reason } : {});
}

/** Single attempt: the endpoint takes no key, so every call sends a new reminder. */
export function sendPaymentReminder(
  tourId: string,
  body: PaymentReminderRequest,
): Promise<PaymentApiOutcome<PaymentReminderResult>> {
  return post(`${tourPaymentsPath(tourId)}/reminders`, body, { maxRetries: 0 });
}

export function createRefund(
  tourId: string,
  orderId: string,
  body: CreateRefundRequest,
  idempotencyKey: string,
): Promise<PaymentApiOutcome<RefundResult>> {
  return post(`${orderPath(tourId, orderId)}/refunds`, body, idempotent(idempotencyKey));
}

/** Single attempt: the endpoint takes no key, so a lost answer is checked on the order. */
export function retryRefund(
  tourId: string,
  orderId: string,
  refundId: string,
): Promise<PaymentApiOutcome<{ refund: PaymentRefund }>> {
  return post(`${orderPath(tourId, orderId)}/refunds/${enc(refundId)}/retry`, undefined, { maxRetries: 0 });
}

// ---------------------------------------------------------------------------
// Exceptions
// ---------------------------------------------------------------------------

export function listPaymentExceptions(
  query: PaymentExceptionQuery = {},
): Promise<PaymentApiOutcome<PaymentExceptionPage>> {
  return get(`${PAYMENTS}/exceptions`, query);
}

export function resolvePaymentException(
  exceptionId: string,
  note: string,
): Promise<PaymentApiOutcome<{ exception: PaymentException }>> {
  return post(`${PAYMENTS}/exceptions/${enc(exceptionId)}/resolve`, { note });
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------

export function listSettlements(query: SettlementQuery = {}): Promise<PaymentApiOutcome<SettlementPage>> {
  return get(`${PAYMENTS}/settlements`, query);
}

export function getSettlement(
  settlementId: string,
): Promise<PaymentApiOutcome<{ settlement: SettlementDetail }>> {
  return get(`${PAYMENTS}/settlements/${enc(settlementId)}`);
}

export function listBankFormats(): Promise<PaymentApiOutcome<{ formats: BankFormat[] }>> {
  return get(`${PAYMENTS}/bank-formats`);
}

/** Creates or replaces the format. */
export function saveBankFormat(
  formatId: string,
  body: BankFormatDefinition,
): Promise<PaymentApiOutcome<{ format: BankFormat }>> {
  return put(`${PAYMENTS}/bank-formats/${enc(formatId)}`, body);
}

/** Then PUT the file to uploadUrl as text/csv. */
export function createBankUpload(
  body: CreateBankUploadRequest,
): Promise<PaymentApiOutcome<CreateBankUploadResult>> {
  return post(`${PAYMENTS}/bank-uploads`, body);
}

export function listBankUploads(query: PageQuery = {}): Promise<PaymentApiOutcome<BankUploadPage>> {
  return get(`${PAYMENTS}/bank-uploads`, query);
}

/** Single attempt (no client retries); the polling loop is the retry. */
export function getBankUpload(uploadId: string): Promise<PaymentApiOutcome<BankUpload>> {
  return run<BankUpload>((options) =>
    apiClient.get(`${PAYMENTS}/bank-uploads/${enc(uploadId)}`, { ...options, maxRetries: 0 }),
  );
}

export function listBankLines(query: BankLineQuery = {}): Promise<PaymentApiOutcome<BankLinePage>> {
  return get(`${PAYMENTS}/bank-lines`, query);
}

export function matchBankLine(
  lineId: string,
  targets: BankMatchTarget[],
): Promise<PaymentApiOutcome<{ line: BankLine }>> {
  return post(`${PAYMENTS}/bank-lines/${enc(lineId)}/match`, { targets });
}

export function unmatchBankLine(lineId: string): Promise<PaymentApiOutcome<{ line: BankLine }>> {
  return post(`${PAYMENTS}/bank-lines/${enc(lineId)}/unmatch`);
}

export function ignoreBankLine(lineId: string, reason: string): Promise<PaymentApiOutcome<{ line: BankLine }>> {
  return post(`${PAYMENTS}/bank-lines/${enc(lineId)}/ignore`, { reason });
}

export function getReconciliationReport(
  from: string,
  to: string,
): Promise<PaymentApiOutcome<ReconciliationPaymentReport>> {
  return get(`${PAYMENTS}/reconciliation/report`, { from, to });
}

export function exportReconciliationReport(from: string, to: string): Promise<PaymentApiOutcome<string>> {
  return getCsv(`${PAYMENTS}/reconciliation/report`, { from, to, format: 'csv' });
}
