/**
 * "Payments enabled" for one tour on Define / Update tour (MANAGE_PAYMENTS).
 * Shown for provisioned tours that are not archived. Saved on its own, apart
 * from the tour form. See docs/design/payments.md § Per-tour enable.
 */

import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import { usePaymentsConfig, useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { setTourPaymentsEnabled } from '../../services/api/paymentsApi';
import { getTourById } from '../../services/api/tourApi';
import { Tour, TourStatus } from '../../types/models';
import { logger } from '../../utils/logger';
import ConfirmDialog from '../artifacts/ConfirmDialog';
import StatusBanner from '../events/StatusBanner';

const TAG = 'TourPaymentsSwitch';

interface Props {
  tour: Tour;
  /** The saved value, after a change or a reload */
  onChanged: (paymentsEnabled: boolean) => void;
}

export default function TourPaymentsSwitch({ tour, onChanged }: Props) {
  const { access, enabled: platformEnabled } = usePaymentsConfig();
  const [pending, setPending] = useState<boolean | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useRefreshPaymentsConfigOnFocus();

  if (!access.tourSwitch || !tour.provisionedAt || tour.status === TourStatus.ARCHIVED) return null;
  const value = tour.paymentsEnabled === true;

  const save = async () => {
    if (pending === null) return;
    setIsSaving(true);
    setError(null);
    try {
      const outcome = await setTourPaymentsEnabled(tour.tourId, pending);
      if (outcome.kind === 'success') {
        onChanged(outcome.data.paymentsEnabled);
        return;
      }
      setError(outcome.error.message);
      // Keep the backend message even when the reload fails.
      const fresh = await getTourById(tour.tourId).catch(() => null);
      if (fresh) onChanged(fresh.paymentsEnabled === true);
    } catch (err) {
      logger.error(TAG, 'Changing tour payments failed', err);
      setError(describeUnexpectedEventError(err));
    } finally {
      setIsSaving(false);
      setPending(null);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>Payments</Text>
      {error ? <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} /> : null}
      <View style={styles.row}>
        <Text style={styles.label}>Payments enabled</Text>
        <Switch accessibilityLabel="Payments enabled" disabled={isSaving} onValueChange={setPending} value={value} />
      </View>
      {!platformEnabled ? (
        <Text style={styles.hint}>Payments are off for the platform, so riders cannot pay yet.</Text>
      ) : null}
      <ConfirmDialog
        visible={pending !== null}
        title={pending ? 'Enable payments for this tour?' : 'Disable payments for this tour?'}
        message={pending
          ? `Riders and applicants of ${tour.name} can pay while payments are on for the platform.`
          : `No new online payments or payment requests can be made for ${tour.name}.`}
        confirmLabel={pending ? 'Enable' : 'Disable'}
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSaving}
        onConfirm={() => void save()}
        onCancel={() => setPending(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 4 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 8, marginTop: 14 },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 40 },
  label: { color: COLORS.textSecondary, fontSize: 13 },
  hint: { color: COLORS.textSecondary, fontSize: 12 },
});
