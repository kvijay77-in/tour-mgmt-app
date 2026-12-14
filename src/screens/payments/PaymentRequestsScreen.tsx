/**
 * Payment requests of the selected tour (MANAGE_PAYMENTS): grouped by title with
 * each participant's status, cancel, and reminders for unpaid requests or
 * priced activities. Online-only.
 * See docs/design/payments.md § Requests and reminders.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderIconButton, HeaderTextButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import CancelRequestDialog, { CancelResult } from '../../components/payments/CancelRequestDialog';
import PaymentStatusBadge from '../../components/payments/PaymentStatusBadge';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig, useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { useTour } from '../../context/TourContext';
import { describeUnexpectedEventError, listEvents } from '../../services/api/eventsApi';
import { listPaymentOrders, sendPaymentReminder } from '../../services/api/paymentsApi';
import type { PaymentOrder, PaymentReminderRequest } from '../../types/payments';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import { canCancelRequest, formatDateTime } from '../../utils/paymentPresentation';
import {
  allowsPaymentRequests,
  groupRequests,
  PricedActivity,
  pricedActivities,
  remindableOrderIds,
  reminderMessage,
  RequestGroup,
} from '../../utils/paymentRequests';

const TAG = 'PaymentRequestsScreen';

const PAGE_SIZE = 100;

interface Props {
  onClose: () => void;
  onCreate: () => void;
  onOpenOrder: (tourId: string, orderId: string) => void;
}

interface PendingReminder {
  message: string;
  request: PaymentReminderRequest;
}

export default function PaymentRequestsScreen({ onClose, onCreate, onOpenOrder }: Props) {
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const { access, enabled } = usePaymentsConfig();
  const tourId = tour?.tourId;
  const canCreate = Boolean(tour) && enabled && allowsPaymentRequests(tour?.status);

  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [activities, setActivities] = useState<PricedActivity[]>([]);
  const [showActivities, setShowActivities] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<CancelResult | null>(null);
  const [cancelling, setCancelling] = useState<PaymentOrder | null>(null);
  const [reminder, setReminder] = useState<PendingReminder | null>(null);
  const [isSending, setIsSending] = useState(false);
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
    setLoadError(null);
    try {
      // Every page, so that each group's counts are complete.
      const all: PaymentOrder[] = [];
      let nextToken: string | undefined;
      do {
        const outcome = await listPaymentOrders(tourId, { purpose: 'REQUEST', limit: PAGE_SIZE, nextToken });
        if (current !== requestId.current) return;
        if (outcome.kind === 'error') {
          setLoadError(outcome.error.message);
          return;
        }
        all.push(...outcome.data.orders);
        nextToken = outcome.data.nextToken ?? undefined;
      } while (nextToken);
      setOrders(all);
      // Only for the activity reminders: without them the requests still show.
      const events = await listEvents(tourId).catch((error) => {
        logger.warn(TAG, 'Priced activities unavailable', error);
        return null;
      });
      if (current !== requestId.current) return;
      if (events?.kind === 'success') setActivities(pricedActivities(events.data));
    } catch (error) {
      logger.error(TAG, 'Loading payment requests failed', error);
      if (current === requestId.current) setLoadError(describeUnexpectedEventError(error));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [isOffline, tourId]);

  // Nothing carries over between tours.
  useEffect(() => {
    setOrders([]);
    setActivities([]);
    setNotice(null);
  }, [tourId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const sendReminder = async () => {
    if (!reminder || !tourId) return;
    setIsSending(true);
    setNotice(null);
    try {
      const outcome = await sendPaymentReminder(tourId, reminder.request);
      setNotice(outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : { kind: 'info', message: reminderMessage(outcome.data) });
      if (outcome.kind === 'error') void load();
    } catch (error) {
      logger.error(TAG, 'Sending a payment reminder failed', error);
      // Never retried automatically: each call sends a new message.
      setNotice({ kind: 'error', message: `${describeUnexpectedEventError(error)} The reminder may not have been sent.` });
    } finally {
      setIsSending(false);
      setReminder(null);
    }
  };

  const groups = useMemo(() => groupRequests(orders), [orders]);

  const renderGroup = ({ item: group }: { item: RequestGroup }) => {
    const due = remindableOrderIds(group.orders);
    return (
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.flex}>
            <Text style={styles.title}>{group.title}</Text>
            <Text style={styles.muted}>{group.paidCount} of {group.orders.length} paid</Text>
          </View>
          {access.manage && enabled && due.length > 0 ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={isOffline || isSending}
              onPress={() => setReminder({
                message: `Remind the ${due.length} participant(s) who have not paid “${group.title}”?`,
                request: { orderIds: due },
              })}
              style={[styles.secondaryButton, (isOffline || isSending) && styles.disabled]}
            >
              <Text style={styles.secondaryText}>Send reminder</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {group.orders.map((order) => (
          <View key={order.orderId} style={styles.row}>
            <TouchableOpacity
              accessibilityLabel={`Open request for ${order.participantName || order.participantId}`}
              accessibilityRole="button"
              onPress={() => onOpenOrder(order.tourId, order.orderId)}
              style={styles.rowBody}
            >
              <View style={styles.flex}>
                <Text style={styles.value}>{order.participantName || 'Unknown'} ({order.participantId})</Text>
                <Text style={styles.muted}>
                  {formatPaise(order.amountPaise)}
                  {order.expiresAt ? ` · expires ${formatDateTime(order.expiresAt)}` : ''}
                </Text>
              </View>
              <PaymentStatusBadge flags={order.flags} status={order.displayStatus} />
            </TouchableOpacity>
            {canCancelRequest(order, access) ? (
              <TouchableOpacity
                accessibilityLabel={`Cancel request for ${order.participantName || order.participantId}`}
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => setCancelling(order)}
                style={[styles.cancelButton, isOffline && styles.disabled]}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </View>
    );
  };

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
      {tour && !allowsPaymentRequests(tour.status) ? (
        <StatusBanner kind="info" message="Payments can be requested once the tour is Open, Active or Completed." />
      ) : null}
      {loadError ? (
        <StatusBanner kind="error" message={loadError} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
      ) : null}
      {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}

      {access.manage && enabled && activities.length > 0 ? (
        <View style={styles.panel}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: showActivities }}
            onPress={() => setShowActivities((shown) => !shown)}
            style={styles.toggle}
          >
            <Text style={styles.title}>{showActivities ? '▾' : '▸'} Remind about unpaid activities</Text>
          </TouchableOpacity>
          {showActivities ? activities.map((activity) => (
            <View key={`${activity.eventId}|${activity.activityId}`} style={styles.row}>
              <View style={styles.rowBody}>
                <View style={styles.flex}>
                  <Text style={styles.value}>{activity.label}</Text>
                  <Text style={styles.muted}>{formatPaise(activity.amountPaise)}</Text>
                </View>
              </View>
              <TouchableOpacity
                accessibilityLabel={`Send reminder for ${activity.label}`}
                accessibilityRole="button"
                disabled={isOffline || isSending}
                onPress={() => setReminder({
                  message: `Remind everyone who can pay for “${activity.label}” today and has not?`,
                  request: { eventId: activity.eventId, activityId: activity.activityId },
                })}
                style={[styles.secondaryButton, (isOffline || isSending) && styles.disabled]}
              >
                <Text style={styles.secondaryText}>Send reminder</Text>
              </TouchableOpacity>
            </View>
          )) : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payment requests"
        showTourChip
        backIcon="home"
        onBack={onClose}
        right={(
          <>
            <HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isOffline} icon="refresh" onPress={() => { setNotice(null); void load(); }} />
            <HeaderTextButton disabled={!canCreate || isOffline} label="New" onPress={onCreate} />
          </>
        )}
      />
      <FlatList
        contentContainerStyle={styles.content}
        data={groups}
        keyExtractor={(group) => group.title}
        ListEmptyComponent={isLoading ? null : <Text style={styles.empty}>No payment requests yet.</Text>}
        ListFooterComponent={isLoading ? <ActivityIndicator color={COLORS.primary} /> : null}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
        renderItem={renderGroup}
      />

      {cancelling ? (
        <CancelRequestDialog
          order={cancelling}
          onClose={() => setCancelling(null)}
          onFinished={(result) => {
            setCancelling(null);
            setNotice(result);
            void load();
          }}
        />
      ) : null}
      <ConfirmDialog
        visible={reminder !== null}
        title="Send reminder?"
        message={reminder?.message ?? ''}
        confirmLabel="Send"
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSending}
        onConfirm={() => void sendReminder()}
        onCancel={() => setReminder(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 900, padding: 16, paddingBottom: 32, width: '100%' },
  panel: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
    padding: 12,
  },
  panelHeader: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  toggle: { justifyContent: 'center', minHeight: 36 },
  row: {
    alignItems: 'center',
    borderTopColor: COLORS.borderLight,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 8,
  },
  rowBody: { alignItems: 'center', flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8, minHeight: 40, minWidth: 0 },
  flex: { flex: 1, minWidth: 0 },
  title: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700' },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  secondaryButton: {
    alignItems: 'center',
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  secondaryText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  cancelButton: { justifyContent: 'center', minHeight: 40, paddingHorizontal: 8 },
  cancelText: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
});
