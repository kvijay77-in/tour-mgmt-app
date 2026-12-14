/**
 * Payment of an activity in the event definition editor: enable, amount,
 * description and, on applicant events, the status set on success. Locked once
 * a payment has been started for the activity. See docs/design/payments.md.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import { usePaymentsConfig } from '../../context/PaymentsConfigContext';
import type { ActivityPayment, ApplicantStatus, EventActivity, ParticipantScope } from '../../types/models';
import { APPLICANT_STATUS_LABELS } from '../../utils/applicantStatus';
import {
  allowedSuccessStatuses,
  effectAllowsPayment,
  effectOf,
  MAX_PAYMENT_DESCRIPTION_LENGTH,
  paymentBlocker,
} from '../../utils/eventEffects';
import { formStyles, FormTextField, FormToggle, SelectField } from './FormFields';

export type PaymentFieldErrors = Partial<
  Record<'payment' | 'paymentAmount' | 'paymentDescription' | 'paymentStatus', string>
>;

interface Props {
  /** With the variant options as currently typed */
  activity: EventActivity;
  /** Amount in rupees as typed */
  amountText: string;
  scope: ParticipantScope;
  /** A payment has been started: the settings cannot change */
  locked: boolean;
  eventSelfServiceAllowed: boolean;
  errors: PaymentFieldErrors;
  wide: boolean;
  disabled: boolean;
  onChange: (patch: { payment?: ActivityPayment; amountText?: string }) => void;
}

export default function ActivityPaymentFields({
  activity,
  amountText,
  scope,
  locked,
  eventSelfServiceAllowed,
  errors,
  wide,
  disabled,
  onChange,
}: Props) {
  const { isConfigured } = usePaymentsConfig();
  const payment = activity.payment;
  const enabled = Boolean(payment?.enabled);

  // A stored payment stays visible even where this build has no payments API.
  if (!isConfigured && !payment) return null;
  if (!enabled && !effectAllowsPayment(effectOf(activity))) return null;

  const blocker = paymentBlocker(activity);
  const readOnly = disabled || locked;
  const update = (patch: Partial<ActivityPayment>) => onChange({ payment: { enabled, ...payment, ...patch } });

  const allowed = allowedSuccessStatuses(activity);
  const current = payment?.onSuccessStatus;
  const statuses = current && !allowed.includes(current) ? [current, ...allowed] : allowed;

  return (
    <View style={styles.section}>
      <Text style={formStyles.sectionLabel}>Payment</Text>
      <FormToggle
        label="Collect a payment"
        value={enabled}
        onChange={(value) => update({ enabled: value })}
        disabled={readOnly || (!enabled && blocker !== null)}
      />
      {blocker ? (
        <Text style={enabled ? formStyles.errorText : formStyles.hint}>{blocker}</Text>
      ) : errors.payment ? (
        <Text style={formStyles.errorText}>{errors.payment}</Text>
      ) : null}
      {locked ? (
        <Text style={formStyles.hint}>
          Locked: a payment has been started for this activity, so these settings cannot change.
        </Text>
      ) : null}

      {enabled ? (
        <>
          <View style={wide ? styles.columns : undefined}>
            <View style={wide ? styles.flex : undefined}>
              <FormTextField
                label="Amount (₹)"
                value={amountText}
                onChangeText={(value) => onChange({ amountText: value })}
                editable={!readOnly}
                error={errors.paymentAmount}
                placeholder="e.g. 25,000"
              />
            </View>
            <View style={wide ? styles.description : undefined}>
              <FormTextField
                label="Payment description"
                value={payment?.description ?? ''}
                onChangeText={(description) => update({ description })}
                editable={!readOnly}
                error={errors.paymentDescription}
                maxLength={MAX_PAYMENT_DESCRIPTION_LENGTH}
                placeholder="Shown to the payer, e.g. Tour fee"
              />
            </View>
          </View>
          {scope === 'APPLICANT' ? (
            <SelectField<ApplicantStatus | ''>
              label="Status on successful payment"
              value={current ?? ''}
              options={[
                { value: '', label: 'No status change' },
                ...statuses.map((status) => ({ value: status, label: APPLICANT_STATUS_LABELS[status] })),
              ]}
              onChange={(status) => update({ onSuccessStatus: status || null })}
              disabled={readOnly}
              error={errors.paymentStatus}
              hint={allowed.length === 0
                ? 'To change the status, choose eligible applicant statuses that can all move to it, for example Confirmed for Tour fee paid.'
                : undefined}
            />
          ) : null}
          {!eventSelfServiceAllowed ? (
            <Text style={styles.warning}>
              Riders cannot pay until "Riders may self-serve" is on for the event.
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopColor: COLORS.borderLight, borderTopWidth: 1, marginTop: 8, paddingTop: 10 },
  columns: { flexDirection: 'row', gap: 16 },
  flex: { flex: 1, minWidth: 0 },
  description: { flex: 2, minWidth: 0 },
  warning: { color: COLORS.warning, fontSize: 12, fontWeight: '600', marginBottom: 8 },
});
