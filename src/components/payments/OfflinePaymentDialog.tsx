/**
 * Record a cash or bank-transfer payment. The amount is fixed; confirming uses
 * one idempotency key, reused when the same details are sent again. Works while
 * payments are off. Online-only.
 * See docs/design/payments.md § Offline payments.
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
import { recordOfflinePayment } from '../../services/api/paymentsApi';
import { getUtcToday } from '../../utils/eventWindows';
import { createActionKeys } from '../../utils/idempotency';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import {
  buildOfflinePaymentRequest,
  MAX_REFERENCE_LENGTH,
  OfflinePaymentDraft,
  OfflinePaymentErrors,
  OfflinePaymentTarget,
  validateOfflinePayment,
} from '../../utils/offlinePayment';
import StatusBanner from '../events/StatusBanner';
import FilterChips from './FilterChips';

const TAG = 'OfflinePaymentDialog';

const METHOD_OPTIONS = [
  { value: 'CASH' as const, label: 'Cash' },
  { value: 'BANK_TRANSFER' as const, label: 'Bank transfer' },
];

interface Props {
  tourId: string;
  target: OfflinePaymentTarget;
  /** After a recorded payment, or a refusal that means the data has changed */
  onChanged: () => void;
  onClose: () => void;
}

export default function OfflinePaymentDialog({ tourId, target, onChanged, onClose }: Props) {
  const { isOffline } = useOffline();
  const [draft, setDraft] = useState<OfflinePaymentDraft>(() => ({ method: 'CASH', reference: '', paidOn: getUtcToday() }));
  const [errors, setErrors] = useState<OfflinePaymentErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [isRecorded, setIsRecorded] = useState(false);
  const keyFor = useRef(createActionKeys()).current;
  const amount = formatPaise(target.amountPaise);
  const participant = target.participantName ? `${target.participantName} (${target.participantId})` : target.participantId;

  const record = async () => {
    const found = validateOfflinePayment(draft, getUtcToday());
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body = buildOfflinePaymentRequest(target, draft);
    setIsSaving(true);
    setFailure(null);
    try {
      const outcome = await recordOfflinePayment(tourId, body, keyFor(body));
      if (outcome.kind === 'error') {
        setFailure(outcome.error.message);
        if (outcome.error.status === 409) onChanged();
        return;
      }
      setIsRecorded(true);
      onChanged();
    } catch (error) {
      logger.error(TAG, 'Recording an offline payment failed', error);
      setFailure(describeUnexpectedEventError(error));
    } finally {
      setIsSaving(false);
    }
  };

  const close = () => {
    if (!isSaving) onClose();
  };

  return (
    <Modal accessibilityViewIsModal animationType="fade" onRequestClose={close} transparent visible>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>{isRecorded ? 'Payment recorded' : 'Record offline payment'}</Text>
            <Text style={styles.value}>{target.title}</Text>
            <Text style={styles.muted}>{participant}</Text>
            <Text style={styles.amount}>{amount}</Text>

            {isRecorded ? null : (
              <>
                <FilterChips
                  includeAll={false}
                  label="Method"
                  onChange={(method) => setDraft({ ...draft, method: method || 'CASH' })}
                  options={METHOD_OPTIONS}
                  value={draft.method}
                />
                <Text style={styles.muted}>{draft.method === 'CASH' ? 'Receipt number' : 'UTR or reference'}</Text>
                <TextInput
                  accessibilityLabel="Reference"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!isSaving}
                  maxLength={MAX_REFERENCE_LENGTH}
                  onChangeText={(reference) => setDraft({ ...draft, reference })}
                  style={[styles.input, errors.reference ? styles.inputError : null]}
                  value={draft.reference}
                />
                {errors.reference ? <Text style={styles.errorText}>{errors.reference}</Text> : null}
                <Text style={styles.muted}>Payment date (YYYY-MM-DD)</Text>
                <TextInput
                  accessibilityLabel="Payment date"
                  autoCorrect={false}
                  editable={!isSaving}
                  onChangeText={(paidOn) => setDraft({ ...draft, paidOn })}
                  style={[styles.input, errors.paidOn ? styles.inputError : null]}
                  value={draft.paidOn}
                />
                {errors.paidOn ? <Text style={styles.errorText}>{errors.paidOn}</Text> : null}
              </>
            )}
            {isOffline && !isRecorded ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
            {failure ? <StatusBanner kind="error" message={failure} /> : null}
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity accessibilityRole="button" disabled={isSaving} onPress={close} style={styles.cancelButton}>
              <Text style={styles.cancelText}>{isRecorded ? 'Done' : 'Cancel'}</Text>
            </TouchableOpacity>
            {isRecorded ? null : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isSaving || isOffline, busy: isSaving }}
                disabled={isSaving || isOffline}
                onPress={() => void record()}
                style={[styles.confirmButton, (isSaving || isOffline) && styles.disabled]}
              >
                {isSaving
                  ? <ActivityIndicator color={COLORS.white} size="small" />
                  : <Text style={styles.confirmText}>Record {amount}</Text>}
              </TouchableOpacity>
            )}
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
  dialog: { backgroundColor: COLORS.surface, borderRadius: 8, maxHeight: '90%', maxWidth: 440, padding: 20, width: '100%' },
  content: { gap: 6 },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  amount: { color: COLORS.textPrimary, fontSize: 24, fontWeight: '700', marginBottom: 6 },
  input: {
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end', marginTop: 16 },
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
  confirmText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
