/** Confirm cancelling an unpaid payment request, with an optional reason. */

import React, { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { COLORS } from '../../constants/colors';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { cancelPaymentRequest } from '../../services/api/paymentsApi';
import type { PaymentOrder } from '../../types/payments';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import ConfirmDialog from '../artifacts/ConfirmDialog';

const TAG = 'CancelRequestDialog';

export interface CancelResult {
  kind: 'info' | 'error';
  message: string;
}

interface Props {
  order: PaymentOrder;
  onClose: () => void;
  /** The order may have changed either way, so the caller reloads. */
  onFinished: (result: CancelResult) => void;
}

export default function CancelRequestDialog({ order, onClose, onFinished }: Props) {
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const cancel = async () => {
    setIsSaving(true);
    let result: CancelResult;
    try {
      const outcome = await cancelPaymentRequest(order.tourId, order.orderId, reason.trim() || undefined);
      result = outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : { kind: 'info', message: 'The request was cancelled.' };
    } catch (error) {
      logger.error(TAG, 'Cancelling the payment request failed', error);
      result = { kind: 'error', message: describeUnexpectedEventError(error) };
    }
    setIsSaving(false);
    onFinished(result);
  };

  return (
    <ConfirmDialog
      visible
      title="Cancel this request?"
      message={`${order.title}, ${formatPaise(order.amountPaise)}, for ${order.participantName || 'Unknown'} (${order.participantId}). It can no longer be paid.`}
      confirmLabel="Cancel request"
      cancelLabel="Keep"
      isSubmitting={isSaving}
      onConfirm={() => void cancel()}
      onCancel={onClose}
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
  );
}

const styles = StyleSheet.create({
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
