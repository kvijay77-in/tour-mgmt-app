/**
 * One payment order (VIEW_PAYMENTS): participant, purpose, amounts, flags,
 * attempts, refunds, reversals and the timeline. An unpaid request can be
 * cancelled with MANAGE_PAYMENTS. Online-only.
 * See docs/design/payments.md § Dashboard and orders.
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import PaymentStatusBadge from '../../components/payments/PaymentStatusBadge';
import PaymentTimeline from '../../components/payments/PaymentTimeline';
import { COLORS } from '../../constants/colors';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig, useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError, listEvents } from '../../services/api/eventsApi';
import { cancelPaymentRequest, getPaymentOrder } from '../../services/api/paymentsApi';
import type { PaymentOrderDetail } from '../../types/payments';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import {
  actorLabel,
  ATTEMPT_STATUS_LABELS,
  canCancelRequest,
  CHANNEL_LABELS,
  codeLabel,
  formatDateTime,
  formatTimeline,
  labelFor,
  PARTICIPANT_TYPE_LABELS,
  PURPOSE_LABELS,
  REFUND_MODE_LABELS,
  REFUND_STATUS_LABELS,
} from '../../utils/paymentPresentation';

const TAG = 'PaymentOrderDetailScreen';

interface Props {
  tourId: string;
  orderId: string;
  onBack: () => void;
}

/** A label and value; nothing when there is no value. */
function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={styles.fact}>
      <Text style={styles.muted}>{label}</Text>
      <Text selectable style={styles.value}>{value}</Text>
    </View>
  );
}

export default function PaymentOrderDetailScreen({ tourId, orderId, onBack }: Props) {
  const { isOffline } = useOffline();
  const { access } = usePaymentsConfig();
  const { getAppUserDisplayName } = useNameDirectory();
  const [loadedOrder, setOrder] = useState<PaymentOrderDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [eventName, setEventName] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const requestId = useRef(0);

  useRefreshPaymentsConfigOnFocus();

  // The screen is reused when it is opened for another order.
  const order = loadedOrder?.orderId === orderId ? loadedOrder : null;

  const load = useCallback(async () => {
    const current = requestId.current + 1;
    requestId.current = current;
    if (isOffline) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const outcome = await getPaymentOrder(tourId, orderId);
      if (current !== requestId.current) return;
      if (outcome.kind === 'error') {
        setLoadError(outcome.error.message);
        return;
      }
      const loaded = outcome.data.order;
      setOrder(loaded);
      if (loaded.eventId) {
        // Name only: without it the event ID is shown.
        const events = await listEvents(tourId).catch(() => null);
        if (current !== requestId.current || events?.kind !== 'success') return;
        setEventName(events.data.find((event) => event.eventId === loaded.eventId)?.eventName ?? null);
      }
    } catch (err) {
      logger.error(TAG, 'Loading the payment order failed', err);
      if (current === requestId.current) setLoadError(describeUnexpectedEventError(err));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [isOffline, orderId, tourId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const closeCancel = () => {
    setIsCancelling(false);
    setReason('');
  };

  const cancelRequest = async () => {
    setIsSaving(true);
    setNotice(null);
    try {
      const outcome = await cancelPaymentRequest(tourId, orderId, reason.trim() || undefined);
      setNotice(outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : { kind: 'info', message: 'The request was cancelled.' });
    } catch (err) {
      logger.error(TAG, 'Cancelling the payment request failed', err);
      setNotice({ kind: 'error', message: describeUnexpectedEventError(err) });
    } finally {
      setIsSaving(false);
      closeCancel();
      // The order may have changed either way.
      await load();
    }
  };

  const staffName = (sub: string) => {
    const name = getAppUserDisplayName(sub);
    return name === 'N/A' ? null : name;
  };
  const participant = order ? order.participantName || 'Unknown' : '';

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payment order"
        subtitle={tourId}
        onBack={onBack}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isSaving || isOffline} icon="refresh" onPress={() => { setNotice(null); void load(); }} />}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
      >
        {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
        {loadError ? (
          <StatusBanner kind="error" message={loadError} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
        ) : null}
        {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}
        {isLoading && !order ? <ActivityIndicator color={COLORS.primary} size="large" /> : null}

        {order ? (
          <>
            <View style={styles.panel}>
              <Text style={styles.title}>{order.title}</Text>
              <PaymentStatusBadge flags={order.flags} status={order.displayStatus} />
              <View style={styles.facts}>
                <Fact label="Amount" value={formatPaise(order.amountPaise)} />
                <Fact label="Paid" value={formatPaise(order.paidPaise)} />
                <Fact label="Refunded" value={formatPaise(order.refundedPaise)} />
              </View>
              <View style={styles.facts}>
                <Fact label="Participant" value={`${participant} (${order.participantId})`} />
                <Fact label="Participant type" value={labelFor(PARTICIPANT_TYPE_LABELS, order.participantType)} />
                <Fact label="Purpose" value={labelFor(PURPOSE_LABELS, order.purpose)} />
                <Fact label="Event" value={order.eventId ? eventName ?? order.eventId : null} />
                <Fact label="Occurrence" value={order.occurrenceId} />
                <Fact label="Created" value={formatDateTime(order.createdAt)} />
                <Fact label="Expires" value={order.expiresAt ? formatDateTime(order.expiresAt) : null} />
                <Fact label="Paid on" value={order.paidAt ? formatDateTime(order.paidAt) : null} />
                <Fact label="Notes" value={order.notes} />
                <Fact label="Order ID" value={order.orderId} />
              </View>
              {canCancelRequest(order, access) ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={isSaving || isOffline}
                  onPress={() => setIsCancelling(true)}
                  style={[styles.dangerButton, (isSaving || isOffline) && styles.disabled]}
                >
                  <Text style={styles.dangerText}>Cancel request</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <Text style={styles.sectionTitle}>Payment attempts</Text>
            {order.attempts.length === 0 ? <Text style={styles.muted}>No payment attempted.</Text> : null}
            {order.attempts.map((attempt) => (
              <View key={attempt.attemptId} style={styles.panel}>
                <Text style={styles.itemTitle}>
                  {labelFor(CHANNEL_LABELS, attempt.channel)} · {labelFor(ATTEMPT_STATUS_LABELS, attempt.status)}
                </Text>
                <View style={styles.facts}>
                  <Fact label="Started" value={formatDateTime(attempt.createdAt)} />
                  <Fact label="Gateway" value={attempt.provider ? `${attempt.provider} (${attempt.mode})` : null} />
                  <Fact label="UTR" value={attempt.utr} />
                  <Fact label="Payer VPA" value={attempt.maskedVpa} />
                  <Fact label="Failure" value={attempt.failureCode ? codeLabel(attempt.failureCode) : null} />
                  <Fact label="Method" value={attempt.offlineMethod ? codeLabel(attempt.offlineMethod) : null} />
                  <Fact label="Reference" value={attempt.offlineReference} />
                  <Fact label="Payment date" value={attempt.paidOn} />
                </View>
              </View>
            ))}

            {order.refunds.length > 0 ? <Text style={styles.sectionTitle}>Refunds</Text> : null}
            {order.refunds.map((refund) => (
              <View key={refund.refundId} style={styles.panel}>
                <Text style={styles.itemTitle}>
                  {formatPaise(refund.amountPaise)} · {labelFor(REFUND_STATUS_LABELS, refund.status)}
                </Text>
                <View style={styles.facts}>
                  <Fact label="Mode" value={labelFor(REFUND_MODE_LABELS, refund.mode)} />
                  <Fact label="Reason" value={refund.reason} />
                  <Fact label="Reference" value={refund.reference} />
                  <Fact label="Requested by" value={refund.requestedBy ? actorLabel(refund.requestedBy, order, staffName) : null} />
                  <Fact label="Created" value={formatDateTime(refund.createdAt)} />
                </View>
              </View>
            ))}

            {order.reversals.length > 0 ? <Text style={styles.sectionTitle}>Reversals and disputes</Text> : null}
            {order.reversals.map((reversal) => (
              <View key={reversal.reversalId} style={styles.panel}>
                <Text style={styles.itemTitle}>
                  {codeLabel(reversal.type)} of {formatPaise(reversal.amountPaise)} · {codeLabel(reversal.status)}
                </Text>
                <Text style={styles.muted}>{formatDateTime(reversal.occurredAt)}</Text>
              </View>
            ))}

            <Text style={styles.sectionTitle}>Timeline</Text>
            <PaymentTimeline lines={formatTimeline(order, staffName)} />
          </>
        ) : null}
      </ScrollView>

      <ConfirmDialog
        visible={isCancelling && order !== null}
        title="Cancel this request?"
        message={order
          ? `${order.title}, ${formatPaise(order.amountPaise)}, for ${participant} (${order.participantId}). It can no longer be paid.`
          : ''}
        confirmLabel="Cancel request"
        cancelLabel="Keep"
        isSubmitting={isSaving}
        onConfirm={() => void cancelRequest()}
        onCancel={closeCancel}
      >
        <TextInput
          accessibilityLabel="Reason (optional)"
          maxLength={500}
          multiline
          onChangeText={setReason}
          placeholder="Reason (optional)"
          placeholderTextColor={COLORS.textDisabled}
          style={styles.input}
          value={reason}
        />
      </ConfirmDialog>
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
    gap: 8,
    marginBottom: 8,
    padding: 12,
  },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 8, marginTop: 14 },
  itemTitle: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  fact: { flexBasis: 200, flexGrow: 1 },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  dangerButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderColor: COLORS.danger,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 16,
  },
  dangerText: { color: COLORS.danger, fontWeight: '700' },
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
});
