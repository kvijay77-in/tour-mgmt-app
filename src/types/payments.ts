/**
 * Payment types (Payments Mgmt API). Amounts are integer paise in INR, times are
 * ISO 8601 UTC and dates are YYYY-MM-DD. See the backend API reference § Payments.
 */

import type { ParticipantScope } from './models';

export type PaymentMode = 'MOCK' | 'SANDBOX' | 'LIVE';

export interface PageQuery {
  limit?: number;
  nextToken?: string;
}

// ---------------------------------------------------------------------------
// Orders, attempts, refunds and timeline
// ---------------------------------------------------------------------------

export type PaymentPurpose = 'ACTIVITY' | 'REQUEST';

export type PaymentOrderStatus = 'OPEN' | 'IN_PROGRESS' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REVERSED';

export type PaymentDisplayStatus = PaymentOrderStatus | 'PARTLY_REFUNDED' | 'REFUNDED';

export type PaymentFlag = 'LATE_COMPLETION' | 'DUPLICATE' | 'OVERPAID';

export type PaymentChannel = 'UPI_INTENT' | 'OFFLINE';

export type PaymentAttemptStatus =
  | 'INITIATED'
  | 'PENDING'
  | 'SUCCESS'
  | 'FAILED'
  | 'EXPIRED'
  | 'UNKNOWN'
  | 'REVERSED';

export type OfflinePaymentMethod = 'CASH' | 'BANK_TRANSFER';

export interface PaymentAttempt {
  attemptId: string;
  channel: PaymentChannel;
  status: PaymentAttemptStatus;
  /** provider and mode are null for offline payments */
  provider: string | null;
  mode: PaymentMode | null;
  utr: string | null;
  maskedVpa: string | null;
  failureCode: string | null;
  offlineMethod: OfflinePaymentMethod | null;
  offlineReference: string | null;
  paidOn: string | null;
  createdAt: string;
}

export type RefundStatus = 'REQUESTED' | 'PENDING' | 'SUCCESS' | 'FAILED';

export type RefundMode = 'GATEWAY' | 'OUTSIDE_GATEWAY';

export interface PaymentRefund {
  refundId: string;
  attemptId: string;
  amountPaise: number;
  status: RefundStatus;
  mode: RefundMode;
  createdAt: string;
  /** reason, reference and requestedBy: order details and refund responses only */
  reason?: string;
  reference?: string | null;
  requestedBy?: string;
}

export interface PaymentOrder {
  orderId: string;
  purpose: PaymentPurpose;
  tourId: string;
  participantType: ParticipantScope;
  participantId: string;
  profileId?: string;
  /** Order list and order details only */
  participantName?: string;
  /** Event, occurrence, activity and activityKey are null for requests */
  eventId: string | null;
  occurrenceId: string | null;
  activityId: string | null;
  activityKey: string | null;
  title: string;
  notes: string | null;
  amountPaise: number;
  currency: 'INR';
  status: PaymentOrderStatus;
  displayStatus: PaymentDisplayStatus;
  paidPaise: number;
  refundedPaise: number;
  flags: PaymentFlag[];
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestAttempt: PaymentAttempt | null;
  refunds: PaymentRefund[];
}

export interface PaymentReversal {
  reversalId: string;
  attemptId: string;
  type: 'REVERSAL' | 'DISPUTE';
  status: 'OPEN' | 'WON' | 'LOST' | 'REVERSED';
  amountPaise: number;
  occurredAt: string;
}

export interface PaymentTimelineEntry {
  at: string;
  /** Unknown types are shown as they are */
  type: string;
  /** SYSTEM, GATEWAY, a staff sub or a profileId */
  actor: string;
  from: string | null;
  to: string | null;
  details?: Record<string, unknown> | null;
}

export interface PaymentOrderDetail extends PaymentOrder {
  attempts: PaymentAttempt[];
  reversals: PaymentReversal[];
  timeline: PaymentTimelineEntry[];
}

export interface PaymentOrderFilters {
  status?: PaymentOrderStatus;
  purpose?: PaymentPurpose;
  eventId?: string;
  activityId?: string;
  participantId?: string;
  /** Created date, inclusive */
  from?: string;
  to?: string;
  q?: string;
}

export type PaymentOrderQuery = PaymentOrderFilters & PageQuery;

export interface PaymentOrderPage {
  orders: PaymentOrder[];
  nextToken: string | null;
}

export type RecordOfflinePaymentRequest = {
  method: OfflinePaymentMethod;
  reference: string;
  paidOn: string;
} & (
  | { orderId: string }
  | {
      eventId: string;
      occurrenceId: string;
      activityId: string;
      participantType: ParticipantScope;
      participantId: string;
    }
);

export interface PaymentParticipant {
  participantType: ParticipantScope;
  participantId: string;
}

export interface CreatePaymentRequestsRequest {
  participants: PaymentParticipant[];
  title: string;
  amountPaise: number;
  expiresAt: string;
  notes?: string;
}

export type PaymentReminderRequest = { orderIds: string[] } | { eventId: string; activityId: string };

export interface PaymentReminderResult {
  recipients: number;
  truncated: boolean;
}

export interface CreateRefundRequest {
  amountPaise: number;
  reason: string;
  mode: RefundMode;
  /** OUTSIDE_GATEWAY only */
  reference?: string;
  /** Default: the attempt that paid the order */
  attemptId?: string;
}

export interface RefundResult {
  refund: PaymentRefund;
  order: PaymentOrder;
}

// ---------------------------------------------------------------------------
// Configuration, settings, merchant and summary
// ---------------------------------------------------------------------------

export interface PaymentsConfig {
  enabled: boolean;
  mode: PaymentMode;
  merchantDisplayName: string | null;
}

export interface PaymentSettings {
  enabled: boolean;
  mode: PaymentMode;
  allowedModes: PaymentMode[];
  maxAmountPaise: number;
  sessionTtlMinutes: number;
  pollIntervalMinutes: number;
  pollBackoffMinutes: number[];
  pollLimitHours: number;
  settlementFetchHourIst: number;
  settlementMissingAfterDays: number;
  riderRateLimit: { count: number; windowMinutes: number };
  mock: { feeBps: number; taxBps: number; refundDelaySeconds: number };
  updatedAt?: string | null;
  updatedBy?: string | null;
}

/** Partial update; nested objects are replaced whole. */
export type UpdatePaymentSettingsRequest = Partial<
  Omit<PaymentSettings, 'allowedModes' | 'updatedAt' | 'updatedBy'>
>;

export interface PaymentMerchantFields {
  merchantId?: string;
  displayName?: string;
  payeeVpa?: string;
  settlementAccountMasked?: string;
  provider?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
}

/** Fields are null until saved. */
export type PaymentMerchant = {
  [K in keyof PaymentMerchantFields]-?: string | null;
} & {
  updatedAt?: string | null;
  updatedBy?: string | null;
  /** Parameter names only; credential values are never returned */
  credentials: { provider: string | null; mode: PaymentMode; configured: boolean; missing: string[] };
};

export interface PaymentTotals {
  collectedPaise: number;
  pendingPaise: number;
  failedPaise: number;
  refundedPaise: number;
  netPaise: number;
}

export interface PaymentSummary {
  tourId: string;
  totals: PaymentTotals;
  byActivity: (PaymentTotals & { eventId: string; activityId: string; title: string })[];
  byRequest: (PaymentTotals & { title: string })[];
  openExceptions: number;
}

// ---------------------------------------------------------------------------
// Exceptions
// ---------------------------------------------------------------------------

export type PaymentExceptionType =
  | 'UNKNOWN_ATTEMPT'
  | 'DUPLICATE_PAYMENT'
  | 'OVERPAYMENT'
  | 'LATE_COMPLETION'
  | 'STATUS_NOT_APPLIED'
  | 'REFUND_FAILED'
  | 'REVERSAL'
  | 'DISPUTE'
  | 'SETTLEMENT_MISSING'
  | 'SETTLEMENT_MISMATCH'
  | 'SETTLEMENT_UNKNOWN'
  | 'BANK_LINE_UNMATCHED';

export type PaymentExceptionStatus = 'OPEN' | 'RESOLVED';

export interface PaymentException {
  /** Absent on BANK_LINE_UNMATCHED entries, which have a lineId instead */
  exceptionId?: string;
  lineId?: string;
  type: PaymentExceptionType;
  status: PaymentExceptionStatus;
  tourId: string | null;
  orderId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  note?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}

export interface PaymentExceptionQuery extends PageQuery {
  tourId?: string;
  type?: PaymentExceptionType;
  status?: PaymentExceptionStatus;
}

export interface PaymentExceptionPage {
  exceptions: PaymentException[];
  nextToken: string | null;
}

// ---------------------------------------------------------------------------
// Reconciliation: settlements, bank formats, uploads, lines and report
// ---------------------------------------------------------------------------

export type SettlementBankMatchStatus = 'UNMATCHED' | 'SUGGESTED' | 'MATCHED';

export interface Settlement {
  settlementId: string;
  provider: string;
  providerRef: string;
  utr: string | null;
  date: string;
  grossPaise: number;
  feesPaise: number;
  taxPaise: number;
  netPaise: number;
  bankMatchStatus: SettlementBankMatchStatus;
}

export interface SettlementLine {
  type: 'PAYMENT' | 'REFUND';
  providerRef: string;
  /** tourId, orderId and attemptId are null on UNKNOWN lines */
  tourId: string | null;
  orderId: string | null;
  attemptId: string | null;
  /** Amounts are negative on refund lines */
  grossPaise: number;
  feePaise: number;
  taxPaise: number;
  netPaise: number;
  result: 'SETTLED' | 'AMOUNT_MISMATCH' | 'UNKNOWN';
}

export interface SettlementDetail extends Settlement {
  lines: SettlementLine[];
}

export interface SettlementQuery extends PageQuery {
  /** Settlement date, inclusive */
  from?: string;
  to?: string;
  status?: SettlementBankMatchStatus;
}

export interface SettlementPage {
  settlements: Settlement[];
  nextToken: string | null;
}

export interface BankFormatDefinition {
  headers: { date: string; type: string; description: string; debit: string; credit: string };
  headerRowIndex: number;
  delimiter: string;
  dateFormats: string[];
  decimalSeparator: '.' | ',';
  referencePatterns: { utr: string; settlementId: Record<string, string> };
  maxFileBytes: number;
}

export interface BankFormat extends BankFormatDefinition {
  formatId: string;
  edited: boolean;
}

export type BankUploadStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'REJECTED' | 'FAILED';

export interface CreateBankUploadRequest {
  formatId: string;
  fileName: string;
  /** Hex */
  sha256: string;
}

export interface CreateBankUploadResult {
  uploadId: string;
  uploadUrl: string;
  expiresAt: string;
}

export interface BankUploadRowError {
  /** 0 = whole file, 1 = first line after the header */
  row: number;
  code: string;
  message: string;
}

export interface BankUpload {
  uploadId: string;
  formatId: string;
  fileName: string;
  status: BankUploadStatus;
  /** null until COMPLETED */
  counts: { rows: number; matched: number; suggested: number; unmatched: number; skipped: number } | null;
  errorCount: number;
  /** Upload details only */
  rowErrors?: BankUploadRowError[];
  createdAt: string;
  createdBy: string;
  processedAt: string | null;
}

export interface BankUploadPage {
  uploads: BankUpload[];
  nextToken: string | null;
}

export type BankLineStatus = 'MATCHED' | 'SUGGESTED' | 'UNMATCHED' | 'IGNORED' | 'MANUAL';

export type BankMatchTarget =
  | { type: 'SETTLEMENT'; id: string }
  | { type: 'OFFLINE_ATTEMPT' | 'REFUND'; id: string; tourId: string; orderId: string };

export interface BankLineHistoryEntry {
  at: string;
  actor: string;
  action: 'AUTO_MATCHED' | 'SUGGESTED' | 'MATCHED' | 'UNMATCHED' | 'IGNORED';
  from: BankLineStatus | null;
  to: BankLineStatus | null;
  targets?: BankMatchTarget[];
  reason?: string | null;
}

export interface BankLine {
  lineId: string;
  uploadId: string;
  row: number;
  date: string;
  type: string;
  description: string;
  debitPaise: number;
  creditPaise: number;
  extractedRef: string | null;
  matchStatus: BankLineStatus;
  matchedTo: BankMatchTarget[];
  history: BankLineHistoryEntry[];
  /** SUGGESTED lines only */
  suggestions?: BankMatchTarget[];
}

export interface BankLineQuery extends PageQuery {
  status?: BankLineStatus;
  uploadId?: string;
  /** Transaction date, inclusive */
  from?: string;
  to?: string;
}

export interface BankLinePage {
  lines: BankLine[];
  nextToken: string | null;
}

export interface ReconciliationAmount {
  count: number;
  amountPaise: number;
}

export interface ReconciliationSide {
  matched: ReconciliationAmount;
  unmatched: ReconciliationAmount;
  ignored: ReconciliationAmount;
}

export interface ReconciliationPaymentReport {
  from: string;
  to: string;
  credits: ReconciliationSide;
  debits: ReconciliationSide;
  shortPaise: number;
  excessPaise: number;
}
