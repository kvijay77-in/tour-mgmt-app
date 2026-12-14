/**
 * Payment totals of the selected tour (VIEW_PAYMENTS): overall, by event and
 * activity, by request, and the number of open exceptions. Web-first table with
 * cards on narrow screens. Online-only.
 * See docs/design/payments.md § Dashboard and orders.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import { COLORS } from '../../constants/colors';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { useTour } from '../../context/TourContext';
import { describeUnexpectedEventError, listEvents } from '../../services/api/eventsApi';
import { getPaymentSummary } from '../../services/api/paymentsApi';
import type { PaymentSummary, PaymentTotals } from '../../types/payments';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import { groupByEvent } from '../../utils/paymentPresentation';

const TAG = 'PaymentsDashboardScreen';

const COLUMNS: { key: keyof PaymentTotals; label: string }[] = [
  { key: 'collectedPaise', label: 'Collected' },
  { key: 'pendingPaise', label: 'Pending' },
  { key: 'failedPaise', label: 'Failed' },
  { key: 'refundedPaise', label: 'Refunded' },
  { key: 'netPaise', label: 'Net' },
];

interface Props {
  onClose: () => void;
  onViewOrders: () => void;
  onViewExceptions: (tourId: string) => void;
}

function TotalsRow({ name, totals, isDesktop, strong, indented }: {
  name: string;
  totals: PaymentTotals;
  isDesktop: boolean;
  strong?: boolean;
  indented?: boolean;
}) {
  return (
    <View style={isDesktop ? styles.row : styles.card}>
      <Text style={[styles.cell, isDesktop && styles.colName, strong && styles.bold, indented && styles.indented]}>
        {name}
      </Text>
      <View style={isDesktop ? styles.amounts : styles.cardAmounts}>
        {COLUMNS.map((column) => (
          <View key={column.key} style={isDesktop ? styles.colAmount : styles.cardAmount}>
            {isDesktop ? null : <Text style={styles.muted}>{column.label}</Text>}
            <Text style={[styles.cell, isDesktop && styles.right, strong && styles.bold]}>
              {formatPaise(totals[column.key])}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function TableHeader({ first }: { first: string }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.headerCell, styles.colName]}>{first}</Text>
      <View style={styles.amounts}>
        {COLUMNS.map((column) => (
          <Text key={column.key} style={[styles.headerCell, styles.colAmount, styles.right]}>{column.label}</Text>
        ))}
      </View>
    </View>
  );
}

export default function PaymentsDashboardScreen({ onClose, onViewOrders, onViewExceptions }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const tourId = tour?.tourId;
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [eventNames, setEventNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useRefreshPaymentsConfigOnFocus();

  const load = useCallback(async () => {
    const current = requestId.current + 1;
    requestId.current = current;
    if (!tourId || isOffline) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [outcome, events] = await Promise.all([
        getPaymentSummary(tourId),
        // Names only: without them the event IDs are shown.
        listEvents(tourId).catch((err) => {
          logger.warn(TAG, 'Event names unavailable', err);
          return null;
        }),
      ]);
      if (current !== requestId.current) return;
      if (events?.kind === 'success') {
        setEventNames(new Map(events.data.map((event) => [event.eventId, event.eventName])));
      }
      if (outcome.kind === 'error') {
        setSummary(null);
        setError(outcome.error.message);
        return;
      }
      setSummary(outcome.data);
    } catch (err) {
      logger.error(TAG, 'Loading the payment summary failed', err);
      if (current === requestId.current) setError(describeUnexpectedEventError(err));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [isOffline, tourId]);

  // Never show one tour's totals under another.
  useEffect(() => {
    setSummary(null);
  }, [tourId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const events = useMemo(() => groupByEvent(summary?.byActivity ?? [], eventNames), [summary, eventNames]);

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payments dashboard"
        showTourChip
        backIcon="home"
        onBack={onClose}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isOffline} icon="refresh" onPress={() => void load()} />}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
      >
        {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
        {error ? (
          <StatusBanner kind="error" message={error} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
        ) : null}
        {isLoading && !summary ? <ActivityIndicator color={COLORS.primary} size="large" /> : null}

        {summary ? (
          <>
            <View style={styles.tiles}>
              {COLUMNS.map((column) => (
                <View key={column.key} style={styles.tile}>
                  <Text style={styles.muted}>{column.label}</Text>
                  <Text style={styles.tileValue}>{formatPaise(summary.totals[column.key])}</Text>
                </View>
              ))}
              <TouchableOpacity
                accessibilityLabel={`Open exceptions: ${summary.openExceptions}. View them.`}
                accessibilityRole="button"
                onPress={() => onViewExceptions(summary.tourId)}
                style={[styles.tile, summary.openExceptions > 0 && styles.tileAlert]}
              >
                <Text style={styles.muted}>Open exceptions</Text>
                <Text style={styles.tileValue}>{summary.openExceptions}</Text>
                <Text style={styles.link}>View</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity accessibilityRole="button" onPress={onViewOrders} style={styles.button}>
              <Text style={styles.buttonText}>View orders</Text>
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>By event and activity</Text>
            {events.length === 0 ? <Text style={styles.muted}>No activity payments yet.</Text> : null}
            {events.length > 0 && isDesktop ? <TableHeader first="Event and activity" /> : null}
            {events.map((event) => (
              <View key={event.eventId}>
                <TotalsRow isDesktop={isDesktop} name={event.eventName} strong totals={event} />
                {event.activities.map((activity) => (
                  <TotalsRow
                    indented
                    isDesktop={isDesktop}
                    key={activity.activityId}
                    name={activity.title}
                    totals={activity}
                  />
                ))}
              </View>
            ))}

            <Text style={styles.sectionTitle}>By request</Text>
            {summary.byRequest.length === 0 ? <Text style={styles.muted}>No payment requests yet.</Text> : null}
            {summary.byRequest.length > 0 && isDesktop ? <TableHeader first="Request" /> : null}
            {summary.byRequest.map((request) => (
              <TotalsRow isDesktop={isDesktop} key={request.title} name={request.title} totals={request} />
            ))}
          </>
        ) : null}
        {!isLoading && !tourId ? <Text style={styles.muted}>No tour selected.</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 1100, padding: 16, paddingBottom: 32, width: '100%' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    flexBasis: 140,
    flexGrow: 1,
    padding: 12,
  },
  tileAlert: { borderColor: COLORS.danger },
  link: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  tileValue: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginTop: 2 },
  button: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 42,
    minWidth: 160,
    paddingHorizontal: 18,
  },
  buttonText: { color: COLORS.white, fontWeight: '700' },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 8, marginTop: 18 },
  row: {
    alignItems: 'center',
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 8,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    marginBottom: 8,
    padding: 10,
  },
  colName: { flex: 2, minWidth: 0 },
  amounts: { flex: 5, flexDirection: 'row', gap: 8 },
  colAmount: { flex: 1, minWidth: 0 },
  cardAmounts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cardAmount: { flexBasis: 90, flexGrow: 1 },
  cell: { color: COLORS.textPrimary, fontSize: 13 },
  headerCell: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  bold: { fontWeight: '700' },
  indented: { paddingLeft: 12 },
  right: { textAlign: 'right' },
});
