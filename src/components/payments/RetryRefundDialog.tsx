/** Confirm asking the gateway again for a refund that failed. */

import React, { useState } from 'react';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { retryRefund } from '../../services/api/paymentsApi';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import { refundOutcome } from '../../utils/refunds';
import type { RefundReference } from '../../utils/paymentExceptions';
import ConfirmDialog from '../artifacts/ConfirmDialog';

const TAG = 'RetryRefundDialog';

interface Props {
  refund: RefundReference;
  /** Shown when known */
  amountPaise?: number;
  onClose: () => void;
  /** The order may have changed either way, so the caller reloads. */
  onFinished: (result: { kind: 'info' | 'error'; message: string }) => void;
}

export default function RetryRefundDialog({ refund, amountPaise, onClose, onFinished }: Props) {
  const [isSaving, setIsSaving] = useState(false);

  const retry = async () => {
    setIsSaving(true);
    let result: { kind: 'info' | 'error'; message: string };
    try {
      const outcome = await retryRefund(refund.tourId, refund.orderId, refund.refundId);
      result = outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : refundOutcome(outcome.data.refund);
    } catch (error) {
      logger.error(TAG, 'Retrying a refund failed', error);
      result = { kind: 'error', message: `${describeUnexpectedEventError(error)} Check the order before retrying.` };
    }
    setIsSaving(false);
    onFinished(result);
  };

  return (
    <ConfirmDialog
      visible
      title="Retry this refund?"
      message={amountPaise === undefined
        ? 'The gateway is asked again for the same refund.'
        : `The gateway is asked again to refund ${formatPaise(amountPaise)}.`}
      confirmLabel="Retry refund"
      cancelLabel="Back"
      confirmTone="primary"
      isSubmitting={isSaving}
      onConfirm={() => void retry()}
      onCancel={onClose}
    />
  );
}
