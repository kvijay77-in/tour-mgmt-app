/**
 * Payment settings (MANAGE_PAYMENTS): the platform switch and mode, tuning
 * values, merchant details and gateway credential status. Every change is
 * confirmed. Credentials are never entered here. Web-first; fields wrap on
 * narrow screens. Online-only.
 * See docs/design/payments.md § Settings and merchant.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import { COLORS } from '../../constants/colors';
import { PAYMENT_CREDENTIALS_GUIDE_URL } from '../../constants/payments';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig, useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import {
  getPaymentMerchant,
  getPaymentSettings,
  PaymentApiOutcome,
  updatePaymentMerchant,
  updatePaymentSettings,
} from '../../services/api/paymentsApi';
import type { PaymentMerchant, PaymentMode, PaymentSettings } from '../../types/payments';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import {
  FormErrors,
  MERCHANT_KEYS,
  MERCHANT_LABELS,
  MerchantDraft,
  merchantChanges,
  toMerchantDraft,
  toTuningDraft,
  TUNING_LABELS,
  TuningDraft,
  tuningChanges,
  validateMerchantDraft,
  validateTuningDraft,
} from '../../utils/paymentSettingsForm';

const TAG = 'PaymentSettingsScreen';

interface Props {
  onClose: () => void;
}

interface PendingChange {
  title: string;
  message: string;
  apply: () => Promise<void>;
}

function Field({ label, value, error, editable, onChangeText }: {
  label: string;
  value: string;
  error?: string;
  editable: boolean;
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        editable={editable}
        onChangeText={onChangeText}
        style={[styles.input, !editable && styles.inputReadOnly, error ? styles.inputError : null]}
        value={value}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function SaveButton({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function PaymentSettingsScreen({ onClose }: Props) {
  const { isOffline } = useOffline();
  const { apply: applyConfig } = usePaymentsConfig();
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [merchant, setMerchant] = useState<PaymentMerchant | null>(null);
  const [tuning, setTuning] = useState<TuningDraft | null>(null);
  const [merchantDraft, setMerchantDraft] = useState<MerchantDraft | null>(null);
  const [tuningErrors, setTuningErrors] = useState<FormErrors<TuningDraft>>({});
  const [merchantErrors, setMerchantErrors] = useState<FormErrors<MerchantDraft>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);

  useRefreshPaymentsConfigOnFocus();

  const load = useCallback(async () => {
    if (isOffline) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [settingsOutcome, merchantOutcome] = await Promise.all([getPaymentSettings(), getPaymentMerchant()]);
      if (settingsOutcome.kind === 'error') {
        setNotice({ kind: 'error', message: settingsOutcome.error.message });
        return;
      }
      if (merchantOutcome.kind === 'error') {
        setNotice({ kind: 'error', message: merchantOutcome.error.message });
        return;
      }
      setSettings(settingsOutcome.data);
      setTuning(toTuningDraft(settingsOutcome.data));
      setMerchant(merchantOutcome.data);
      setMerchantDraft(toMerchantDraft(merchantOutcome.data));
      setTuningErrors({});
      setMerchantErrors({});
    } catch (error) {
      logger.error(TAG, 'Loading payment settings failed', error);
      setNotice({ kind: 'error', message: describeUnexpectedEventError(error) });
    } finally {
      setIsLoading(false);
    }
  }, [isOffline]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Runs a confirmed write; on a refusal the message is shown and the screen reloaded. */
  async function write<T>(send: () => Promise<PaymentApiOutcome<T>>, onSaved: (data: T) => Promise<void> | void) {
    setIsSaving(true);
    setNotice(null);
    try {
      const outcome = await send();
      if (outcome.kind === 'error') {
        setNotice({ kind: 'error', message: outcome.error.message });
        await load();
        return;
      }
      await onSaved(outcome.data);
      setNotice({ kind: 'info', message: 'Saved. Changes take effect within a minute.' });
    } catch (error) {
      logger.error(TAG, 'Saving payment settings failed', error);
      setNotice({ kind: 'error', message: describeUnexpectedEventError(error) });
    } finally {
      setIsSaving(false);
      setPending(null);
    }
  }

  /** The switch and mode leave unsaved tuning and merchant edits alone. */
  const saveSwitch = (change: { enabled?: boolean; mode?: PaymentMode }) => write(
    () => updatePaymentSettings(change),
    async (saved) => {
      setSettings(saved);
      applyConfig({ enabled: saved.enabled && saved.allowedModes.includes(saved.mode), mode: saved.mode });
      // Credential status depends on the mode.
      const outcome = await getPaymentMerchant();
      if (outcome.kind === 'success') setMerchant(outcome.data);
    },
  );

  const confirmEnabled = (enabled: boolean) => setPending({
    title: enabled ? 'Switch payments on?' : 'Switch payments off?',
    message: enabled
      ? `Payments are switched on for the platform in ${settings?.mode} mode. Each tour must also be enabled on Define / Update tour.`
      : 'No new online payments or payment requests can be made. Offline payments and refunds stay available.',
    apply: () => saveSwitch({ enabled }),
  });

  const confirmMode = (mode: PaymentMode) => setPending({
    title: `Change mode to ${mode}?`,
    message: mode === 'LIVE'
      ? 'New payments will move real money through the gateway.'
      : `New payments will use the ${mode} gateway.`,
    apply: () => saveSwitch({ mode }),
  });

  const confirmTuning = () => {
    if (!settings || !tuning) return;
    const errors = validateTuningDraft(tuning);
    setTuningErrors(errors);
    if (Object.keys(errors).length > 0) return;
    const changes = tuningChanges(tuning, settings);
    if (Object.keys(changes).length === 0) return;
    const lines = [
      changes.maxAmountPaise !== undefined ? `Maximum amount: ${formatPaise(changes.maxAmountPaise)}` : null,
      ...(['sessionTtlMinutes', 'pollIntervalMinutes', 'settlementFetchHourIst'] as const)
        .map((key) => (changes[key] !== undefined ? `${TUNING_LABELS[key]}: ${changes[key]}` : null)),
    ].filter(Boolean);
    setPending({
      title: 'Save payment settings?',
      message: lines.join('\n'),
      apply: () => write(() => updatePaymentSettings(changes), (saved) => {
        setSettings(saved);
        setTuning(toTuningDraft(saved));
      }),
    });
  };

  const confirmMerchant = () => {
    if (!merchant || !merchantDraft) return;
    const errors = validateMerchantDraft(merchantDraft, merchant);
    setMerchantErrors(errors);
    if (Object.keys(errors).length > 0) return;
    const changes = merchantChanges(merchantDraft, merchant);
    if (Object.keys(changes).length === 0) return;
    setPending({
      title: 'Save merchant details?',
      message: MERCHANT_KEYS.filter((key) => changes[key] !== undefined)
        .map((key) => `${MERCHANT_LABELS[key]}: ${changes[key]}`)
        .join('\n'),
      apply: () => write(() => updatePaymentMerchant(changes), (saved) => {
        setMerchant(saved);
        setMerchantDraft(toMerchantDraft(saved));
        if (saved.displayName) applyConfig({ merchantDisplayName: saved.displayName });
      }),
    });
  };

  const editable = !isSaving && !isOffline;
  const tuningChanged = Boolean(tuning && settings)
    && JSON.stringify(tuning) !== JSON.stringify(toTuningDraft(settings!));
  const merchantChanged = Boolean(merchantDraft && merchant)
    && JSON.stringify(merchantDraft) !== JSON.stringify(toMerchantDraft(merchant!));
  const credentials = merchant?.credentials;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Payment settings"
        backIcon="home"
        onBack={onClose}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isSaving} icon="refresh" onPress={() => { setNotice(null); void load(); }} />}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isOffline ? <StatusBanner kind="warning" message="Payment settings require a connection." /> : null}
        {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}
        {isLoading ? <ActivityIndicator color={COLORS.primary} size="large" /> : null}

        {!isLoading && settings && tuning && merchant && merchantDraft ? (
          <>
            <Text style={styles.sectionTitle}>Payments</Text>
            <View style={styles.switchRow}>
              <Text style={styles.value}>Payments are {settings.enabled ? 'on' : 'off'}</Text>
              <Switch accessibilityLabel="Payments on" disabled={!editable} onValueChange={confirmEnabled} value={settings.enabled} />
            </View>
            <Text style={styles.label}>Mode</Text>
            <View accessibilityRole="radiogroup" style={styles.segments}>
              {settings.allowedModes.map((mode) => {
                const selected = mode === settings.mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: !editable }}
                    disabled={!editable || selected}
                    onPress={() => confirmMode(mode)}
                    style={[styles.segment, selected && styles.segmentSelected]}
                  >
                    <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{mode}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {!settings.allowedModes.includes(settings.mode) ? (
              <StatusBanner kind="warning" message={`The saved mode ${settings.mode} is not allowed here, so payments stay off. Choose another mode.`} />
            ) : null}

            <Text style={styles.sectionTitle}>Limits and timing</Text>
            <View style={styles.fields}>
              {(Object.keys(TUNING_LABELS) as (keyof TuningDraft)[]).map((key) => (
                <Field
                  key={key}
                  editable={editable}
                  error={tuningErrors[key]}
                  label={TUNING_LABELS[key]}
                  onChangeText={(value) => {
                    setTuning({ ...tuning, [key]: value });
                    setTuningErrors((errors) => ({ ...errors, [key]: undefined }));
                  }}
                  value={tuning[key]}
                />
              ))}
            </View>
            <SaveButton disabled={!editable || !tuningChanged} label="Save settings" onPress={confirmTuning} />

            <Text style={styles.sectionTitle}>Merchant</Text>
            <View style={styles.fields}>
              {MERCHANT_KEYS.map((key) => (
                <Field
                  key={key}
                  editable={editable}
                  error={merchantErrors[key]}
                  label={MERCHANT_LABELS[key]}
                  onChangeText={(value) => {
                    setMerchantDraft({ ...merchantDraft, [key]: value });
                    setMerchantErrors((errors) => ({ ...errors, [key]: undefined }));
                  }}
                  value={merchantDraft[key]}
                />
              ))}
            </View>
            <SaveButton disabled={!editable || !merchantChanged} label="Save merchant" onPress={confirmMerchant} />

            <Text style={styles.sectionTitle}>Gateway credentials</Text>
            {credentials?.configured ? (
              <Text style={styles.configured}>
                Credentials configured ({credentials.provider}, {credentials.mode} mode)
              </Text>
            ) : (
              <View>
                <Text style={styles.missing}>
                  {credentials?.provider
                    ? `Credentials missing for ${credentials.provider} in ${credentials.mode} mode:`
                    : `No gateway provider is set for ${credentials?.mode} mode. It needs:`}
                </Text>
                {credentials?.missing.map((name) => <Text key={name} style={styles.value}>• {name}</Text>)}
              </View>
            )}
            <TouchableOpacity
              accessibilityRole="link"
              onPress={() => {
                Linking.openURL(PAYMENT_CREDENTIALS_GUIDE_URL)
                  .catch((error) => logger.warn(TAG, 'Unable to open the credentials guide', error));
              }}
              style={styles.link}
            >
              <Text style={styles.linkText}>How to store gateway credentials</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </ScrollView>

      <ConfirmDialog
        visible={pending !== null}
        title={pending?.title ?? ''}
        message={pending?.message ?? ''}
        confirmLabel="Confirm"
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSaving}
        onConfirm={() => void pending?.apply()}
        onCancel={() => setPending(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 900, padding: 16, paddingBottom: 32, width: '100%' },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 10, marginTop: 18 },
  switchRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  label: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 5 },
  segments: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  segment: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
  },
  segmentSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  segmentText: { color: COLORS.textPrimary, fontSize: 13 },
  segmentTextSelected: { color: COLORS.white, fontWeight: '700' },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flexBasis: 260, flexGrow: 1 },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  inputReadOnly: { backgroundColor: COLORS.gray[100], color: COLORS.textSecondary },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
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
  disabled: { opacity: 0.45 },
  configured: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  missing: { color: COLORS.danger, fontSize: 14, fontWeight: '600', marginBottom: 4 },
  link: { justifyContent: 'center', minHeight: 40 },
  linkText: { color: COLORS.primary, fontSize: 14, fontWeight: '600' },
});
