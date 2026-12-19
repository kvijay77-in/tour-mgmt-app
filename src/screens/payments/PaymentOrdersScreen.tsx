/**
 * Payment orders of the selected tour (VIEW_PAYMENTS): search, filters, paging
 * and CSV export of the filtered list. Web-first table with a list on narrow
 * screens. Online-only.
 * See docs/design/payments.md § Dashboard and orders.
 */

import DatePickerField from '../../components/common/DatePickerField';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenHeader, { HeaderIconButton, HeaderTextButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import FilterChips from '../../components/payments/FilterChips';
import PaymentStatusBadge from '../../components/payments/PaymentStatusBadge';
import { COLORS } from '../../constants/colors';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { useTour } from '../../context/TourContext';
import { describeUnexpectedEventError, listEvents } from '../../services/api/eventsApi';
import { exportPaymentOrders, getPaymentSummary, listPaymentOrders } from '../../services/api/paymentsApi';
import type { PaymentOrder, PaymentOrderFilters, PaymentPurpose } from '../../types/payments';
import { exportCsv } from '../../utils/csvExport';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import {
  buildOrderFilters,
  EMPTY_ORDER_FILTERS,
  formatDateTime,
  MAX_SEARCH_LENGTH,
  mergeOrderPages,
  ORDER_STATUS_FILTERS,
  ORDER_STATUS_LABELS,
  OrderFilterDraft,
  OrderFilterErrors,
  ordersExportFileName,
  PURPOSE_LABELS,
} from '../../utils/paymentPresentation';

const TAG = 'PaymentOrdersScreen';

const PAGE_SIZE = 50;

interface Props {
  onBack: () => void;
  onOpenOrder: (tourId: string, orderId: string) => void;
}

/** Activities that have payments, as choices for the event and activity filters. */
interface ActivityChoice {
  eventId: string;
  eventName: string;
  activityId: string;
  title: string;
}

function FilterInput({ label, value, placeholder, error, maxLength, onChangeText, onSubmit }: {
  label: string;
  value: string;
  placeholder?: string;
  error?: string;
  maxLength?: number;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={maxLength}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textDisabled}
        returnKeyType="search"
        style={[styles.input, error ? styles.inputError : null]}
        value={value}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export default function PaymentOrdersScreen({ onBack, onOpenOrder }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const tourId = tour?.tourId;

  const [draft, setDraft] = useState<OrderFilterDraft>(EMPTY_ORDER_FILTERS);
  const [errors, setErrors] = useState<OrderFilterErrors>({});
  /** The filters of the list shown; the export uses the same ones. */
  const [filters, setFilters] = useState<PaymentOrderFilters>({});
  const [showFilters, setShowFilters] = useState(false);
  const [choices, setChoices] = useState<ActivityChoice[]>([]);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const extraPages = useRef(false);

  useRefreshPaymentsConfigOnFocus();

  const load = useCallback(async (token?: string) => {
    const current = requestId.current + 1;
    requestId.current = current;
    if (!tourId || isOffline) {
      setIsLoading(false);
      return;
    }
    extraPages.current = Boolean(token);
    setIsLoading(true);
    setError(null);
    try {
      const outcome = await listPaymentOrders(tourId, { ...filters, limit: PAGE_SIZE, nextToken: token });
      if (current !== requestId.current) return;
      if (outcome.kind === 'error') {
        setError(outcome.error.message);
        return;
      }
      const page = outcome.data;
      setOrders((shown) => (token ? mergeOrderPages(shown, page.orders) : page.orders));
      setNextToken(page.nextToken);
    } catch (err) {
      logger.error(TAG, 'Loading payment orders failed', err);
      if (current === requestId.current) setError(describeUnexpectedEventError(err));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [filters, isOffline, tourId]);

  // Nothing carries over between tours.
  useEffect(() => {
    setDraft(EMPTY_ORDER_FILTERS);
    setErrors({});
    setFilters((current) => (Object.keys(current).length > 0 ? {} : current));
    setChoices([]);
    extraPages.current = false;
  }, [tourId]);

  // Never show the orders of other filters while the new ones load.
  useEffect(() => {
    setOrders([]);
    setNextToken(null);
    extraPages.current = false;
  }, [filters, tourId]);

  // Also on return from an order, unless that would drop further pages already shown.
  useFocusEffect(
    useCallback(() => {
      if (!extraPages.current) void load();
    }, [load]),
  );

  useEffect(() => {
    if (!tourId || isOffline) return undefined;
    let isCurrent = true;
    (async () => {
      try {
        const [summary, events] = await Promise.all([getPaymentSummary(tourId), listEvents(tourId)]);
        if (!isCurrent || summary.kind !== 'success') return;
        const names = new Map(events.kind === 'success'
          ? events.data.map((event) => [event.eventId, event.eventName])
          : []);
        setChoices(summary.data.byActivity.map((row) => ({
          eventId: row.eventId,
          eventName: names.get(row.eventId) ?? row.eventId,
          activityId: row.activityId,
          title: row.title,
        })));
      } catch (err) {
        logger.warn(TAG, 'Event and activity filters unavailable', err);
      }
    })();
    return () => {
      isCurrent = false;
    };
  }, [isOffline, tourId]);

  const apply = (next: OrderFilterDraft) => {
    setDraft(next);
    const result = buildOrderFilters(next);
    setErrors(result.errors);
    if (Object.keys(result.errors).length === 0) setFilters(result.filters);
  };
  const submit = () => apply(draft);
  const edit = (change: Partial<OrderFilterDraft>) => setDraft((current) => ({ ...current, ...change }));

  const exportOrders = async () => {
    if (!tourId) return;
    setIsExporting(true);
    setError(null);
    try {
      const outcome = await exportPaymentOrders(tourId, filters);
      if (outcome.kind === 'error') {
        setError(outcome.error.message);
        return;
      }
      await exportCsv(ordersExportFileName(tourId), outcome.data);
    } catch (err) {
      logger.error(TAG, 'Exporting payment orders failed', err);
      setError('The CSV file could not be exported.');
    } finally {
      setIsExporting(false);
    }
  };

  const eventOptions = useMemo(
    () => [...new Map(choices.map((choice) => [choice.eventId, choice.eventName])).entries()]
      .map(([value, label]) => ({ value, label })),
    [choices],
  );
  const activityOptions = useMemo(
    () => choices.filter((choice) => choice.eventId === draft.eventId)
      .map((choice) => ({ value: choice.activityId, label: choice.title })),
    [choices, draft.eventId],
  );
  const filterCount = Object.keys(filters).filter((key) => key !== 'q').length;

  const renderOrder = ({ item }: { item: PaymentOrder }) => (
    <TouchableOpacity
      accessibilityLabel={`Open order for ${item.participantName || item.participantId}, ${item.title}`}
      accessibilityRole="button"
      onPress={() => onOpenOrder(item.tourId, item.orderId)}
      style={isDesktop ? styles.row : styles.card}
    >
      {isDesktop ? (
        <>
          <Text numberOfLines={2} style={[styles.cell, styles.colName]}>
            {item.participantName || 'Unknown'} ({item.participantId})
          </Text>
          <Text numberOfLines={2} style={[styles.cell, styles.colName]}>{item.title}</Text>
          <Text style={[styles.cell, styles.colAmount]}>{formatPaise(item.amountPaise)}</Text>
          <Text style={[styles.cell, styles.colAmount]}>{formatPaise(item.paidPaise)}</Text>
          <Text style={[styles.cell, styles.colAmount]}>{formatPaise(item.refundedPaise)}</Text>
          <View style={styles.colStatus}><PaymentStatusBadge flags={item.flags} status={item.displayStatus} /></View>
          <Text style={[styles.cell, styles.colDate]}>{formatDateTime(item.createdAt)}</Text>
        </>
      ) : (
        <>
          <View style={styles.cardHeader}>
            <Text style={[styles.cell, styles.bold, styles.flex]}>
              {item.participantName || 'Unknown'} ({item.participantId})
            </Text>
            <Text style={[styles.cell, styles.bold]}>{formatPaise(item.amountPaise)}</Text>
          </View>
          <Text style={styles.cell}>{item.title}</Text>
          <PaymentStatusBadge flags={item.flags} status={item.displayStatus} />
          <Text style={styles.muted}>{formatDateTime(item.createdAt)}</Text>
        </>
      )}
    </TouchableOpacity>
  );

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
      {error ? (
        <StatusBanner kind="error" message={error} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
      ) : null}

      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search orders"
          maxLength={MAX_SEARCH_LENGTH}
          onChangeText={(q) => edit({ q })}
          onSubmitEditing={submit}
          placeholder="Search name, ID, UTR or reference"
          placeholderTextColor={COLORS.textDisabled}
          returnKeyType="search"
          style={[styles.input, styles.flex]}
          value={draft.q}
        />
        <TouchableOpacity accessibilityRole="button" onPress={submit} style={styles.button}>
          <Text style={styles.buttonText}>Search</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ expanded: showFilters }}
          onPress={() => setShowFilters((shown) => !shown)}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryText}>Filters{filterCount > 0 ? ` (${filterCount})` : ''}</Text>
        </TouchableOpacity>
      </View>

      {showFilters ? (
        <View style={styles.filters}>
          <FilterChips
            label="Status"
            onChange={(status) => apply({ ...draft, status })}
            options={ORDER_STATUS_FILTERS.map((value) => ({ value, label: ORDER_STATUS_LABELS[value] }))}
            value={draft.status}
          />
          <FilterChips
            label="Purpose"
            onChange={(purpose) => apply({
              ...draft,
              purpose,
              // Requests belong to no event.
              ...(purpose === 'REQUEST' ? { eventId: '', activityId: '' } : null),
            })}
            options={(Object.keys(PURPOSE_LABELS) as PaymentPurpose[])
              .map((value) => ({ value, label: PURPOSE_LABELS[value] }))}
            value={draft.purpose}
          />
          {draft.purpose !== 'REQUEST' && eventOptions.length > 0 ? (
            <FilterChips
              label="Event"
              onChange={(eventId) => apply({ ...draft, eventId, activityId: '' })}
              options={eventOptions}
              value={draft.eventId}
            />
          ) : null}
          {draft.eventId ? (
            <FilterChips
              label="Activity"
              onChange={(activityId) => apply({ ...draft, activityId })}
              options={activityOptions}
              value={draft.activityId}
            />
          ) : null}
          <View style={styles.fields}>
            <FilterInput
              label="Participant ID"
              onChangeText={(participantId) => edit({ participantId })}
              onSubmit={submit}
              value={draft.participantId}
            />
            <DatePickerField
              clearable
              error={errors.from}
              label="Created from"
              onChange={(from) => edit({ from })}
              value={draft.from}
              variant="filter"
            />
            <DatePickerField
              clearable
              error={errors.to}
              label="Created to"
              onChange={(to) => edit({ to })}
              value={draft.to}
              variant="filter"
            />
          </View>
          <View style={styles.searchRow}>
            <TouchableOpacity accessibilityRole="button" onPress={submit} style={styles.button}>
              <Text style={styles.buttonText}>Apply</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => apply(EMPTY_ORDER_FILTERS)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryText}>Clear</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {isDesktop && orders.length > 0 ? (
        <View style={styles.row}>
          <Text style={[styles.headerCell, styles.colName]}>Participant</Text>
          <Text style={[styles.headerCell, styles.colName]}>Purpose</Text>
          <Text style={[styles.headerCell, styles.colAmount]}>Amount</Text>
          <Text style={[styles.headerCell, styles.colAmount]}>Paid</Text>
          <Text style={[styles.headerCell, styles.colAmount]}>Refunded</Text>
          <Text style={[styles.headerCell, styles.colStatus]}>Status</Text>
          <Text style={[styles.headerCell, styles.colDate]}>Created</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payment orders"
        showTourChip
        onBack={onBack}
        right={(
          <>
            <HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isOffline} icon="refresh" onPress={() => void load()} />
            <HeaderTextButton busy={isExporting} disabled={!tourId || isOffline} label="Export" onPress={() => void exportOrders()} />
          </>
        )}
      />
      <FlatList
        contentContainerStyle={styles.content}
        data={orders}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.orderId}
        ListEmptyComponent={isLoading ? null : <Text style={styles.empty}>No orders found.</Text>}
        ListFooterComponent={(
          <View style={styles.footer}>
            {isLoading ? <ActivityIndicator color={COLORS.primary} /> : null}
            {!isLoading && nextToken ? (
              <TouchableOpacity accessibilityRole="button" onPress={() => void load(nextToken)} style={styles.secondaryButton}>
                <Text style={styles.secondaryText}>Load more</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
        renderItem={renderOrder}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 1200, padding: 16, paddingBottom: 32, width: '100%' },
  searchRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  filters: { marginBottom: 4 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 10 },
  field: { flexBasis: 200, flexGrow: 1 },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    minWidth: 160,
    paddingHorizontal: 12,
  },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  button: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 16,
  },
  buttonText: { color: COLORS.white, fontWeight: '700' },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 16,
  },
  secondaryText: { color: COLORS.primary, fontWeight: '700' },
  row: {
    alignItems: 'center',
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    paddingVertical: 8,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
    marginBottom: 8,
    padding: 10,
  },
  cardHeader: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  cell: { color: COLORS.textPrimary, fontSize: 13 },
  headerCell: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  bold: { fontWeight: '700' },
  colName: { flex: 2, minWidth: 0 },
  colAmount: { textAlign: 'right', width: 95 },
  colStatus: { width: 130 },
  colDate: { width: 110 },
  footer: { alignItems: 'center', paddingVertical: 12 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
});
