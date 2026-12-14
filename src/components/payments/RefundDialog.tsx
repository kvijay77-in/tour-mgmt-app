/**
 * Refund all or part of a payment (REFUND_PAYMENTS): the form, then a
 * confirmation with the amount in words. One idempotency key per confirmed
 * refund, reused when the same refund is sent again. Works while payments are
 * off. Online-only. See docs/design/payments.md § Refunds.
 */

import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { createRefund } from '../../services/api/paymentsApi';
import type { CreateRefundRequest, PaymentOrderDetail, PaymentRefund, RefundMode } from '../../types/payments';
import { createActionKeys } from '../../utils/idempotency';
import { logger } from '../../utils/logger';
import { formatPaise, paiseInWords } from '../../utils/money';
import {
  CHANNEL_LABELS,
  codeLabel,
  formatDateTime,
  labelFor,
  REFUND_MODE_LABELS,
} from '../../utils/paymentPresentation';
import {
  buildRefundRequest,
  MAX_REFUND_REASON_LENGTH,
  MAX_REFUND_REFERENCE_LENGTH,
  refundableAttempts,
  RefundDraft,
  RefundErrors,
  refundModes,
  refundOutcome,
  validateRefund,
} from '../../utils/refunds';
import StatusBanner from '../events/StatusBanner';
import FilterChips from './FilterChips';

const TAG = 'RefundDialog';

interface Props {
  order: PaymentOrderDetail;
  /** After a refund was sent, or when the order has changed */
  onChanged: () => void;
  onClose: () => void;
}

function Field({ label, value, error, multiline, maxLength, onChangeText }: {
  label: string;
  value: string;
  error?: string;
  multiline?: boolean;
  maxLength?: number;
  onChangeText: (value: string) => void;
}) {
  return (
    <View>
      <Text style={styles.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        style={[styles.input, multiline && styles.inputMultiline, error ? styles.inputError : null]}
        value={value}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export default function RefundDialog({ order, onChanged, onClose }: Props) {
  const { isOffline } = useOffline();
  const choices = refundableAttempts(order);
  const [attemptId, setAttemptId] = useState(() => choices[0]?.attempt.attemptId ?? '');
  const [draft, setDraft] = useState<RefundDraft>({ amount: '', reason: '', mode: 'GATEWAY', reference: '' });
  const [errors, setErrors] = useState<RefundErrors>({});
  /** The refund being confirmed */
  const [pending, setPending] = useState<CreateRefundRequest | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState<PaymentRefund | null>(null);
  /** A call got no answer, so the order may have changed */
  const isUncertain = useRef(false);
  const keyFor = useRef(createActionKeys()).current;

  const choice = choices.find((item) => item.attempt.attemptId === attemptId) ?? choices[0];
  const modes = choice ? refundModes(choice.attempt) : [];
  const mode: RefundMode = modes.includes(draft.mode) ? draft.mode : modes[0] ?? 'OUTSIDE_GATEWAY';
  const participant = `${order.participantName || 'Unknown'} (${order.participantId})`;

  const review = () => {
    if (!choice) return;
    const current = { ...draft, mode };
    const found = validateRefund(current, choice.remainingPaise);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setFailure(null);
    setPending(buildRefundRequest(current, choice.attempt.attemptId));
  };

  const send = async () => {
    if (!pending) return;
    setIsSaving(true);
    setFailure(null);
    try {
      const outcome = await createRefund(order.tourId, order.orderId, pending, keyFor([order.orderId, pending]));
      if (outcome.kind === 'error') {
        setFailure(outcome.error.message);
        setPending(null);
        if (outcome.error.status === 409) onChanged();
        return;
      }
      isUncertain.current = false;
      setSent(outcome.data.refund);
      setPending(null);
      onChanged();
    } catch (error) {
      logger.error(TAG, 'Creating a refund failed', error);
      isUncertain.current = true;
      // Stays on the confirmation: the same request with the same key is safe.
      setFailure(`${describeUnexpectedEventError(error)} The refund may have been made. Choose Confirm refund again to check without refunding twice.`);
    } finally {
      setIsSaving(false);
    }
  };

  const close = () => {
    if (isSaving) return;
    if (isUncertain.current) onChanged();
    onClose();
  };

  const result = sent ? refundOutcome(sent) : null;
  const title = sent ? 'Refund sent' : pending ? 'Confirm refund' : 'Refund';

  return (
    <Modal accessibilityViewIsModal animationType="fade" onRequestClose={close} transparent visible>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.value}>{order.title}</Text>
            <Text style={styles.muted}>{participant}</Text>

            {result ? <StatusBanner kind={result.kind} message={result.message} /> : null}

            {!sent && pending ? (
              <>
                <Text style={styles.amount}>{formatPaise(pending.amountPaise)}</Text>
                <Text style={styles.value}>{paiseInWords(pending.amountPaise)}</Text>
                <Text style={styles.value}>{labelFor(REFUND_MODE_LABELS, pending.mode)}</Text>
                {pending.reference ? <Text style={styles.value}>Reference: {pending.reference}</Text> : null}
                <Text style={styles.value}>Reason: {pending.reason}</Text>
                <Text style={styles.muted}>A refund does not change the activity record or applicant status.</Text>
              </>
            ) : null}

            {!sent && !pending && !choice ? <Text style={styles.value}>Nothing is left to refund.</Text> : null}

            {!sent && !pending && choice ? (
              <>
                {choices.length > 1 ? (
                  <FilterChips
                    includeAll={false}
                    label="Payment to refund"
                    onChange={setAttemptId}
                    options={choices.map(({ attempt }) => ({
                      value: attempt.attemptId,
                      label: `${attempt.utr ?? attempt.offlineReference ?? labelFor(CHANNEL_LABELS, attempt.channel)} · ${formatDateTime(attempt.createdAt)}`,
                    }))}
                    value={choice.attempt.attemptId}
                  />
                ) : null}
                <Text style={styles.value}>
                  {choice.attempt.offlineMethod
                    ? codeLabel(choice.attempt.offlineMethod)
                    : labelFor(CHANNEL_LABELS, choice.attempt.channel)}
                  {' '}payment of {formatPaise(choice.paidPaise)}
                </Text>
                <Text style={styles.muted}>Already refunded or pending: {formatPaise(choice.refundedPaise)}</Text>
                <Text style={styles.value}>Up to {formatPaise(choice.remainingPaise)} can be refunded.</Text>
                <Field error={errors.amount} label="Amount (₹)" onChangeText={(amount) => setDraft({ ...draft, amount })} value={draft.amount} />
                <FilterChips
                  includeAll={false}
                  label="How the money is returned"
                  onChange={(value) => setDraft({ ...draft, mode: value || mode })}
                  options={modes.map((value) => ({ value, label: REFUND_MODE_LABELS[value] }))}
                  value={mode}
                />
                {mode === 'OUTSIDE_GATEWAY' ? (
                  <Field
                    error={errors.reference}
                    label="Reference (UTR or receipt)"
                    maxLength={MAX_REFUND_REFERENCE_LENGTH}
                    onChangeText={(reference) => setDraft({ ...draft, reference })}
                    value={draft.reference}
                  />
                ) : null}
                <Field
                  error={errors.reason}
                  label="Reason"
                  maxLength={MAX_REFUND_REASON_LENGTH}
                  multiline
                  onChangeText={(reason) => setDraft({ ...draft, reason })}
                  value={draft.reason}
                />
              </>
            ) : null}

            {isOffline && !sent ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
            {failure ? <StatusBanner kind="error" message={failure} /> : null}
          </ScrollView>

          <View style={styles.actions}>
            {pending && !sent ? (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => { setPending(null); setFailure(null); }}
                style={styles.cancelButton}
              >
                <Text style={styles.cancelText}>Back</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity accessibilityRole="button" disabled={isSaving} onPress={close} style={styles.cancelButton}>
              <Text style={styles.cancelText}>{sent ? 'Done' : 'Cancel'}</Text>
            </TouchableOpacity>
            {!sent && choice ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isSaving || isOffline, busy: isSaving }}
                disabled={isSaving || isOffline}
                onPress={() => (pending ? void send() : review())}
                style={[styles.confirmButton, pending && styles.dangerButton, (isSaving || isOffline) && styles.disabled]}
              >
                {isSaving
                  ? <ActivityIndicator color={COLORS.white} size="small" />
                  : <Text style={styles.confirmText}>{pending ? 'Confirm refund' : 'Continue'}</Text>}
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  dialog: { backgroundColor: COLORS.surface, borderRadius: 8, maxHeight: '90%', maxWidth: 480, padding: 20, width: '100%' },
  content: { gap: 6 },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  amount: { color: COLORS.textPrimary, fontSize: 24, fontWeight: '700' },
  input: {
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  inputMultiline: { minHeight: 64, paddingVertical: 10, textAlignVertical: 'top' },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'flex-end', marginTop: 16 },
  cancelButton: { justifyContent: 'center', minHeight: 42, paddingHorizontal: 14 },
  cancelText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  confirmButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 42,
    minWidth: 120,
    paddingHorizontal: 16,
  },
  dangerButton: { backgroundColor: COLORS.danger },
  confirmText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
