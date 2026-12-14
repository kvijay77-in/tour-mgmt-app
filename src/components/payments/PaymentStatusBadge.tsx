/** Status of a payment order and its flags. */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import type { PaymentDisplayStatus, PaymentFlag } from '../../types/payments';
import { FLAG_LABELS, labelFor, ORDER_STATUS_LABELS, PaymentTone, statusTone } from '../../utils/paymentPresentation';

interface Props {
  status: PaymentDisplayStatus;
  flags?: PaymentFlag[];
}

export default function PaymentStatusBadge({ status, flags = [] }: Props) {
  return (
    <View style={styles.row}>
      <View style={[styles.badge, toneStyles[statusTone(status)]]}>
        <Text style={styles.text}>{labelFor(ORDER_STATUS_LABELS, status)}</Text>
      </View>
      {flags.map((flag) => (
        <View key={flag} style={styles.flag}>
          <Text style={styles.flagText}>{labelFor(FLAG_LABELS, flag)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  badge: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2 },
  text: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '700' },
  flag: { backgroundColor: COLORS.surface, borderColor: COLORS.danger, borderRadius: 4, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1 },
  flagText: { color: COLORS.textPrimary, fontSize: 11 },
});

const toneStyles: Record<PaymentTone, object> = StyleSheet.create({
  success: { backgroundColor: '#DCFCE7', borderColor: COLORS.success },
  warning: { backgroundColor: '#FEF3C7', borderColor: COLORS.warning },
  danger: { backgroundColor: '#FEE2E2', borderColor: COLORS.danger },
  info: { backgroundColor: '#DBEAFE', borderColor: COLORS.info },
  neutral: { backgroundColor: COLORS.gray[100], borderColor: COLORS.gray[300] },
});
