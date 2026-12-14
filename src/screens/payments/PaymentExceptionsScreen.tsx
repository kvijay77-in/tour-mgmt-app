/**
 * Cases that need an organizer (VIEW_PAYMENTS), across tours: filter, open the
 * order, resolve with a note (MANAGE_PAYMENTS) and retry a failed refund
 * (REFUND_PAYMENTS). Online-only.
 * See docs/design/payments.md § Exceptions.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderIconButton, ScreenHeaderBackIcon } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import FilterChips from '../../components/payments/FilterChips';
import RetryRefundDialog from '../../components/payments/RetryRefundDialog';
import { COLORS } from '../../constants/colors';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig, useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { listPaymentExceptions, resolvePaymentException } from '../../services/api/paymentsApi';
import { listTours } from '../../services/api/tourApi';
import type { PaymentException, PaymentExceptionStatus, PaymentExceptionType } from '../../types/payments';
import { logger } from '../../utils/logger';
import {
  canResolveException,
  EXCEPTION_LABELS,
  exceptionDetails,
  exceptionHint,
  exceptionKey,
  exceptionLabel,
  exceptionLinks,
  MAX_RESOLUTION_NOTE_LENGTH,
  mergeExceptionPages,
  RefundReference,
  retryableRefund,
  validateResolutionNote,
} from '../../utils/paymentExceptions';
import { formatDateTime } from '../../utils/paymentPresentation';

const TAG = 'PaymentExceptionsScreen';

const PAGE_SIZE = 50;

const STATUS_OPTIONS = [
  { value: 'OPEN' as const, label: 'Open' },
  { value: 'RESOLVED' as const, label: 'Resolved' },
];

interface Props {
  /** Opened for one tour (from the dashboard) */
  initialTourId?: string;
  backIcon: ScreenHeaderBackIcon;
  onBack: () => void;
  onOpenOrder: (tourId: string, orderId: string) => void;
  onOpenBankLine: (uploadId: string, lineId: string) => void;
  onOpenSettlement: (settlementId: string) => void;
}

interface Notice {
  kind: 'info' | 'error';
  message: string;
}

export default function PaymentExceptionsScreen({
  initialTourId, backIcon, onBack, onOpenOrder, onOpenBankLine, onOpenSettlement,
}: Props) {
  const { isOffline } = useOffline();
  const { access } = usePaymentsConfig();
  const { getAppUserDisplayName } = useNameDirectory();

  const [status, setStatus] = useState<PaymentExceptionStatus>('OPEN');
  const [tourFilter, setTourFilter] = useState(initialTourId ?? '');
  const [type, setType] = useState<PaymentExceptionType | ''>('');
  const [showFilters, setShowFilters] = useState(false);
  const [tours, setTours] = useState<{ value: string; label: string }[]>([]);
  const [items, setItems] = useState<PaymentException[]>([]);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [resolving, setResolving] = useState<PaymentException | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [retrying, setRetrying] = useState<RefundReference | null>(null);
  const requestId = useRef(0);
  const extraPages = useRef(false);

  useRefreshPaymentsConfigOnFocus();

  useEffect(() => {
    setTourFilter(initialTourId ?? '');
  }, [initialTourId]);

  const load = useCallback(async (token?: string) => {
    const current = requestId.current + 1;
    requestId.current = current;
    if (isOffline) {
      setIsLoading(false);
      return;
    }
    extraPages.current = Boolean(token);
    setIsLoading(true);
    setLoadError(null);
    try {
      const outcome = await listPaymentExceptions({
        status,
        tourId: tourFilter || undefined,
        type: type || undefined,
        limit: PAGE_SIZE,
        nextToken: token,
      });
      if (current !== requestId.current) return;
      if (outcome.kind === 'error') {
        setLoadError(outcome.error.message);
        return;
      }
      const page = outcome.data;
      setItems((shown) => (token ? mergeExceptionPages(shown, page.exceptions) : page.exceptions));
      setNextToken(page.nextToken);
    } catch (error) {
      logger.error(TAG, 'Loading payment exceptions failed', error);
      if (current === requestId.current) setLoadError(describeUnexpectedEventError(error));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [isOffline, status, tourFilter, type]);

  // Never show the cases of other filters while the new ones load.
  useEffect(() => {
    setItems([]);
    setNextToken(null);
    extraPages.current = false;
  }, [status, tourFilter, type]);

  // Also on return from an order, unless that would drop further pages already shown.
  useFocusEffect(
    useCallback(() => {
      if (!extraPages.current) void load();
    }, [load]),
  );

  useEffect(() => {
    if (isOffline) return undefined;
    let isCurrent = true;
    listTours(undefined, { includeCancelled: true })
      .then((found) => {
        if (isCurrent) setTours(found.map((tour) => ({ value: tour.tourId, label: tour.name || tour.tourId })));
      })
      // Without the list only "All" and the tour already chosen are offered.
      .catch((error) => logger.warn(TAG, 'Tour filter unavailable', error));
    return () => {
      isCurrent = false;
    };
  }, [isOffline]);

  const tourOptions = useMemo(
    () => (!tourFilter || tours.some((tour) => tour.value === tourFilter)
      ? tours
      : [...tours, { value: tourFilter, label: tourFilter }]),
    [tourFilter, tours],
  );
  const filterCount = [tourFilter, type].filter(Boolean).length;

  const closeResolve = () => {
    setResolving(null);
    setNote('');
    setNoteError(null);
  };

  const resolve = async () => {
    if (!resolving?.exceptionId) return;
    const problem = validateResolutionNote(note);
    setNoteError(problem);
    if (problem) return;
    setIsSaving(true);
    setNotice(null);
    try {
      const outcome = await resolvePaymentException(resolving.exceptionId, note.trim());
      setNotice(outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : { kind: 'info', message: 'Resolved. No money was moved.' });
    } catch (error) {
      logger.error(TAG, 'Resolving a payment exception failed', error);
      setNotice({ kind: 'error', message: describeUnexpectedEventError(error) });
    } finally {
      setIsSaving(false);
      closeResolve();
      // The case may have changed either way.
      void load();
    }
  };

  const renderItem = ({ item }: { item: PaymentException }) => {
    const refund = retryableRefund(item, access);
    const hint = exceptionHint(item.type);
    const resolvedBy = item.resolvedBy ? getAppUserDisplayName(item.resolvedBy) : null;
    const { tourId, orderId } = item;
    const { bankLine, settlementId } = exceptionLinks(item, access);
    return (
      <View style={styles.panel}>
        <Text style={styles.title}>{exceptionLabel(item.type)}</Text>
        <Text style={styles.muted}>{[formatDateTime(item.createdAt), tourId].filter(Boolean).join(' · ')}</Text>
        {hint ? <Text style={styles.value}>{hint}</Text> : null}
        {exceptionDetails(item.details).map((line) => <Text key={line} selectable style={styles.muted}>{line}</Text>)}
        {item.status === 'RESOLVED' ? (
          <Text style={styles.value}>
            Resolved {formatDateTime(item.resolvedAt)}
            {resolvedBy && resolvedBy !== 'N/A' ? ` by ${resolvedBy}` : ''}: {item.note}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {tourId && orderId ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => onOpenOrder(tourId, orderId)} style={styles.button}>
              <Text style={styles.buttonText}>Open order</Text>
            </TouchableOpacity>
          ) : null}
          {bankLine ? (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => onOpenBankLine(bankLine.uploadId, bankLine.lineId)}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Open bank line</Text>
            </TouchableOpacity>
          ) : null}
          {settlementId ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => onOpenSettlement(settlementId)} style={styles.button}>
              <Text style={styles.buttonText}>Open settlement</Text>
            </TouchableOpacity>
          ) : null}
          {refund ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={isOffline}
              onPress={() => setRetrying(refund)}
              style={[styles.button, isOffline && styles.disabled]}
            >
              <Text style={styles.buttonText}>Retry refund</Text>
            </TouchableOpacity>
          ) : null}
          {canResolveException(item, access) ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={isOffline}
              onPress={() => setResolving(item)}
              style={[styles.button, isOffline && styles.disabled]}
            >
              <Text style={styles.buttonText}>Resolve</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
      {loadError ? (
        <StatusBanner kind="error" message={loadError} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
      ) : null}
      {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}
      <FilterChips includeAll={false} label="Status" onChange={(value) => setStatus(value || 'OPEN')} options={STATUS_OPTIONS} value={status} />
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: showFilters }}
        onPress={() => setShowFilters((shown) => !shown)}
        style={styles.toggle}
      >
        <Text style={styles.buttonText}>Filters{filterCount > 0 ? ` (${filterCount})` : ''}</Text>
      </TouchableOpacity>
      {showFilters ? (
        <>
          <FilterChips label="Tour" onChange={setTourFilter} options={tourOptions} value={tourFilter} />
          <FilterChips
            label="Type"
            onChange={setType}
            options={(Object.keys(EXCEPTION_LABELS) as PaymentExceptionType[])
              .map((value) => ({ value, label: EXCEPTION_LABELS[value] }))}
            value={type}
          />
        </>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payment exceptions"
        backIcon={backIcon}
        onBack={onBack}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isOffline} icon="refresh" onPress={() => { setNotice(null); void load(); }} />}
      />
      <FlatList
        contentContainerStyle={styles.content}
        data={items}
        keyExtractor={exceptionKey}
        ListEmptyComponent={isLoading ? null : <Text style={styles.empty}>No exceptions found.</Text>}
        ListFooterComponent={(
          <View style={styles.footer}>
            {isLoading ? <ActivityIndicator color={COLORS.primary} /> : null}
            {!isLoading && nextToken ? (
              <TouchableOpacity accessibilityRole="button" onPress={() => void load(nextToken)} style={styles.button}>
                <Text style={styles.buttonText}>Load more</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
        renderItem={renderItem}
      />

      <ConfirmDialog
        visible={resolving !== null}
        title="Resolve this exception?"
        message={resolving ? `${exceptionLabel(resolving.type)}. Add a note saying what was done. Resolving moves no money.` : ''}
        confirmLabel="Resolve"
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSaving}
        onConfirm={() => void resolve()}
        onCancel={closeResolve}
      >
        <TextInput
          accessibilityLabel="Resolution note"
          maxLength={MAX_RESOLUTION_NOTE_LENGTH}
          multiline
          onChangeText={(value) => { setNote(value); setNoteError(null); }}
          placeholder="Note"
          placeholderTextColor={COLORS.textDisabled}
          style={[styles.input, noteError ? styles.inputError : null]}
          value={note}
        />
        {noteError ? <Text style={styles.errorText}>{noteError}</Text> : null}
      </ConfirmDialog>
      {retrying ? (
        <RetryRefundDialog
          refund={retrying}
          onClose={() => setRetrying(null)}
          onFinished={(result) => {
            setRetrying(null);
            // A retry does not close the case.
            setNotice(result.kind === 'info'
              ? { ...result, message: `${result.message} Resolve the case once the refund succeeds.` }
              : result);
            void load();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 900, padding: 16, paddingBottom: 32, width: '100%' },
  toggle: { alignSelf: 'flex-start', justifyContent: 'center', marginBottom: 8, minHeight: 40 },
  panel: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
    marginBottom: 8,
    padding: 12,
  },
  title: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700' },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    alignItems: 'center',
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  buttonText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  input: {
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    marginTop: 12,
    minHeight: 64,
    padding: 10,
    textAlignVertical: 'top',
  },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  footer: { alignItems: 'center', paddingVertical: 12 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
});
