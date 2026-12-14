import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, EVENT_ACTIVITY_STEP_COLORS } from '../../constants/colors';
import { ActivityStep, ActivityStepStatus } from '../../utils/eventActivity';
import type { PaymentTone } from '../../utils/paymentPresentation';
import ToneBadge from '../payments/ToneBadge';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

export const ACTIVITY_STEP_LABELS: Record<ActivityStepStatus, string> = {
  PENDING: 'Pending',
  COMPLETED: 'Completed',
  OPTED_OUT: 'Opted out',
  FLAGGED: 'Flagged',
  BLOCKED: 'Waiting for earlier activity',
  QUEUED: 'Saved on this device',
};

export const ACTIVITY_STEP_ICONS: Record<ActivityStepStatus, IconName> = {
  PENDING: 'radio-button-unchecked',
  COMPLETED: 'check-circle',
  OPTED_OUT: 'remove-circle-outline',
  FLAGGED: 'flag',
  BLOCKED: 'lock-outline',
  QUEUED: 'schedule',
};

export interface ActivityStepperProps {
  steps: Array<ActivityStep & {
    isSelf?: boolean;
    meta?: string;
    /** Status of the payment that completed it */
    payment?: { label: string; tone: PaymentTone };
    /** A button under the step, e.g. recording its payment */
    action?: { label: string; onPress: () => void };
  }>;
}

/** Vertical stepper, one node per activity in sequence order. */
export default function ActivityStepper({ steps }: ActivityStepperProps) {
  return (
    <View accessibilityRole="list">
      {steps.map((step, index) => {
        const color = EVENT_ACTIVITY_STEP_COLORS[step.status];
        const label = ACTIVITY_STEP_LABELS[step.status];
        return (
          <View
            // A grouped step would hide its button from screen readers.
            accessible={!step.action}
            accessibilityLabel={`${step.name}, ${label}${step.payment ? `, ${step.payment.label}` : ''}${step.isSelf ? ', self' : ''}${step.mandatory ? ', mandatory' : ''}`}
            key={step.activityId}
            style={styles.step}
          >
            <View style={styles.rail}>
              <MaterialIcons name={ACTIVITY_STEP_ICONS[step.status]} size={22} color={color} />
              {index < steps.length - 1 ? <View style={styles.connector} /> : null}
            </View>
            <View style={styles.body}>
              <Text style={styles.name}>
                {step.name}
                {step.isSelf ? <Text style={styles.selfLabel}> · Self</Text> : null}
                {step.mandatory ? <Text style={styles.mandatory}> · Mandatory</Text> : null}
              </Text>
              <Text style={[styles.status, { color }]}>{label}</Text>
              {step.payment ? <ToneBadge label={step.payment.label} tone={step.payment.tone} /> : null}
              {step.meta ? <Text style={styles.meta}>{step.meta}</Text> : null}
              {step.action ? (
                <TouchableOpacity accessibilityRole="button" onPress={step.action.onPress} style={styles.action}>
                  <Text style={styles.actionText}>{step.action.label}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 10, minHeight: 48 },
  rail: { alignItems: 'center', width: 24 },
  connector: { backgroundColor: COLORS.border, flex: 1, marginVertical: 2, width: 2 },
  body: { flex: 1, paddingBottom: 12 },
  name: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  mandatory: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '400' },
  selfLabel: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  status: { fontSize: 12, marginTop: 2 },
  meta: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  action: {
    alignSelf: 'flex-start',
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 36,
    paddingHorizontal: 10,
  },
  actionText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
});
