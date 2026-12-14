/**
 * Bank statement lines (RECONCILE_PAYMENTS): filter by status and upload,
 * confirm suggestions, match, unmatch and ignore. Online-only.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import BankLineCard from '../../components/payments/BankLineCard';
import FilterChips from '../../components/payments/FilterChips';
import ListFooter from '../../components/payments/ListFooter';
import MatchBankLineDialog from '../../components/payments/MatchBankLineDialog';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import { usePagedList } from '../../components/payments/usePagedList';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import {
  ignoreBankLine,
  listBankLines,
  listBankUploads,
  matchBankLine,
  PaymentApiOutcome,
  unmatchBankLine,
} from '../../services/api/paymentsApi';
import type { BankLine, BankLineStatus, BankMatchTarget } from '../../types/payments';
import {
  MatchCandidate,
  matchTotals,
  MAX_IGNORE_REASON_LENGTH,
  validateIgnoreReason,
} from '../../utils/bankMatching';
import { logger } from '../../utils/logger';
import { formatDateTime } from '../../utils/paymentPresentation';
import { BANK_LINE_STATUS_LABELS } from '../../utils/reconciliation';

const TAG = 'BankLinesScreen';
const PAGE_SIZE = 50;
const SEARCH_PAGE_SIZE = 100;
const UPLOAD_CHOICES = 10;

const STATUS_OPTIONS = (Object.keys(BANK_LINE_STATUS_LABELS) as BankLineStatus[])
  .map((value) => ({ value, label: BANK_LINE_STATUS_LABELS[value] }));

const lineKey = (line: BankLine) => line.lineId;

/** One line of an upload; there is no endpoint for a single line. */
async function findBankLine(uploadId: string, lineId: string) {
  let nextToken: string | undefined;
  do {
    const outcome = await listBankLines({ uploadId, limit: SEARCH_PAGE_SIZE, nextToken });
    if (outcome.kind === 'error') return outcome;
    const found = outcome.data.lines.find((line) => line.lineId === lineId);
    if (found) return { kind: 'success' as const, data: { items: [found], nextToken: null } };
    nextToken = outcome.data.nextToken ?? undefined;
  } while (nextToken);
  return { kind: 'success' as const, data: { items: [] as BankLine[], nextToken: null } };
}

interface Props {
  initialUploadId?: string;
  /** Shown alone, with a way to the whole upload */
  initialLineId?: string;
  onBack: () => void;
  onOpenOrder: (tourId: string, orderId: string) => void;
  onOpenSettlement: (settlementId: string) => void;
}

interface Notice {
  kind: 'info' | 'error';
  message: string;
}

type Pending =
  | { type: 'confirm'; line: BankLine; target: BankMatchTarget; candidate: MatchCandidate | null }
  | { type: 'unmatch'; line: BankLine }
  | { type: 'ignore'; line: BankLine };

export default function BankLinesScreen({
  initialUploadId, initialLineId, onBack, onOpenOrder, onOpenSettlement,
}: Props) {
  const { isOffline } = useOffline();
  const [status, setStatus] = useState<BankLineStatus | ''>('');
  const [uploadId, setUploadId] = useState(initialUploadId ?? '');
  const [lineId, setLineId] = useState(initialLineId ?? '');
  const [uploads, setUploads] = useState<{ value: string; label: string }[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [matching, setMatching] = useState<BankLine | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useRefreshPaymentsConfigOnFocus();

  useEffect(() => {
    setUploadId(initialUploadId ?? '');
    setLineId(initialLineId ?? '');
  }, [initialLineId, initialUploadId]);

  const fetchPage = useCallback(async (nextToken?: string) => {
    if (uploadId && lineId) return findBankLine(uploadId, lineId);
    const outcome = await listBankLines({
      status: status || undefined,
      uploadId: uploadId || undefined,
      limit: PAGE_SIZE,
      nextToken,
    });
    return outcome.kind === 'error'
      ? outcome
      : { kind: 'success' as const, data: { items: outcome.data.lines, nextToken: outcome.data.nextToken } };
  }, [lineId, status, uploadId]);
  const list = usePagedList(fetchPage, lineKey);

  useEffect(() => {
    if (isOffline) return undefined;
    let isCurrent = true;
    listBankUploads({ limit: UPLOAD_CHOICES })
      .then((outcome) => {
        if (!isCurrent || outcome.kind !== 'success') return;
        setUploads(outcome.data.uploads
          .filter((item) => item.status === 'COMPLETED' || item.status === 'FAILED')
          .map((item) => ({ value: item.uploadId, label: `${item.fileName} (${formatDateTime(item.createdAt)})` })));
      })
      // Without the list only "All" and the upload already chosen are offered.
      .catch((error) => logger.warn(TAG, 'Upload filter unavailable', error));
    return () => {
      isCurrent = false;
    };
  }, [isOffline]);

  const uploadOptions = !uploadId || uploads.some((item) => item.value === uploadId)
    ? uploads
    : [...uploads, { value: uploadId, label: uploadId }];

  const closePending = () => {
    setPending(null);
    setReason('');
    setReasonError(null);
  };

  const finish = (result: Notice & { line?: BankLine }) => {
    setNotice({ kind: result.kind, message: result.message });
    // A refused action means the line is no longer what is shown.
    if (result.line) list.replace(result.line);
    else void list.load();
  };

  const send = async (action: () => Promise<PaymentApiOutcome<{ line: BankLine }>>, done: string) => {
    setIsSaving(true);
    setNotice(null);
    let result: Notice & { line?: BankLine };
    try {
      const outcome = await action();
      result = outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : { kind: 'info', message: done, line: outcome.data.line };
    } catch (error) {
      logger.error(TAG, 'Changing a bank line failed', error);
      result = { kind: 'error', message: describeUnexpectedEventError(error) };
    }
    setIsSaving(false);
    closePending();
    finish(result);
  };

  const confirm = () => {
    if (!pending) return;
    const { lineId: id } = pending.line;
    if (pending.type === 'confirm') {
      void send(() => matchBankLine(id, [pending.target]), 'The line was matched.');
    } else if (pending.type === 'unmatch') {
      void send(() => unmatchBankLine(id), 'The line is unmatched.');
    } else {
      const problem = validateIgnoreReason(reason);
      setReasonError(problem);
      if (!problem) void send(() => ignoreBankLine(id, reason.trim()), 'The line is ignored.');
    }
  };

  const dialog = () => {
    if (pending?.type === 'unmatch') {
      return {
        title: 'Unmatch this line?',
        message: 'The line goes back to Unmatched and what it was matched to is free again. No money is moved.',
        label: 'Unmatch',
      };
    }
    if (pending?.type === 'ignore') {
      return { title: 'Ignore this line?', message: 'For lines that are not tour payments. Say why.', label: 'Ignore' };
    }
    const totals = pending?.candidate ? ` ${matchTotals(pending.line, [pending.candidate]).message}` : '';
    return {
      title: 'Confirm this match?',
      message: `${pending?.candidate?.title ?? 'The suggested entry'}.${totals}`,
      label: 'Confirm',
    };
  };
  const content = dialog();

  const openTarget = (target: BankMatchTarget) => {
    if (target.type === 'SETTLEMENT') onOpenSettlement(target.id);
    else onOpenOrder(target.tourId, target.orderId);
  };

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
      {list.error ? (
        <StatusBanner kind="error" message={list.error} primaryAction={{ label: 'Retry', onPress: () => void list.load() }} />
      ) : null}
      {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}
      {lineId ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => setLineId('')} style={styles.toggle}>
          <Text style={shared.secondaryText}>Show all lines of the upload</Text>
        </TouchableOpacity>
      ) : (
        <>
          <FilterChips label="Status" onChange={setStatus} options={STATUS_OPTIONS} value={status} />
          <FilterChips label="Upload" onChange={setUploadId} options={uploadOptions} value={uploadId} />
        </>
      )}
    </View>
  );

  return (
    <View style={shared.container}>
      <ScreenHeader
        title="Bank lines"
        onBack={onBack}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={list.isLoading || isOffline} icon="refresh" onPress={() => { setNotice(null); void list.load(); }} />}
      />
      <FlatList
        contentContainerStyle={shared.content}
        data={list.items}
        keyExtractor={lineKey}
        ListEmptyComponent={list.isLoading ? null : <Text style={shared.empty}>No bank lines found.</Text>}
        ListFooterComponent={(
          <ListFooter isLoading={list.isLoading} nextToken={list.nextToken} onLoadMore={(token) => void list.load(token)} />
        )}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={list.isLoading} onRefresh={() => void list.load()} />}
        renderItem={({ item }) => (
          <BankLineCard
            disabled={isOffline || isSaving}
            line={item}
            onConfirmSuggestion={(line, target, candidate) => setPending({ type: 'confirm', line, target, candidate })}
            onIgnore={(line) => setPending({ type: 'ignore', line })}
            onMatch={setMatching}
            onOpenTarget={openTarget}
            onUnmatch={(line) => setPending({ type: 'unmatch', line })}
          />
        )}
      />

      <ConfirmDialog
        visible={pending !== null}
        title={content.title}
        message={content.message}
        confirmLabel={content.label}
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSaving}
        onConfirm={confirm}
        onCancel={closePending}
      >
        {pending?.type === 'ignore' ? (
          <>
            <TextInput
              accessibilityLabel="Reason for ignoring"
              maxLength={MAX_IGNORE_REASON_LENGTH}
              multiline
              onChangeText={(value) => { setReason(value); setReasonError(null); }}
              placeholder="Reason"
              placeholderTextColor={COLORS.textDisabled}
              style={[shared.input, styles.reason, reasonError ? shared.inputError : null]}
              value={reason}
            />
            {reasonError ? <Text style={shared.errorText}>{reasonError}</Text> : null}
          </>
        ) : null}
      </ConfirmDialog>
      {matching ? (
        <MatchBankLineDialog
          line={matching}
          onClose={() => setMatching(null)}
          onFinished={(result) => {
            setMatching(null);
            finish(result);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { alignSelf: 'flex-start', justifyContent: 'center', marginBottom: 8, minHeight: 40 },
  reason: { marginTop: 12, minHeight: 64, paddingVertical: 10, textAlignVertical: 'top' },
});
