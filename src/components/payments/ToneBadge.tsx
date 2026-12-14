/** A status label coloured by its tone. */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import type { PaymentTone } from '../../utils/paymentPresentation';

export default function ToneBadge({ label, tone }: { label: string; tone: PaymentTone }) {
  return (
    <View style={[styles.badge, toneStyles[tone]]}>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', borderRadius: 12, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2 },
  text: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '700' },
});

const toneStyles: Record<PaymentTone, object> = StyleSheet.create({
  success: { backgroundColor: '#DCFCE7', borderColor: COLORS.success },
  warning: { backgroundColor: '#FEF3C7', borderColor: COLORS.warning },
  danger: { backgroundColor: '#FEE2E2', borderColor: COLORS.danger },
  info: { backgroundColor: '#DBEAFE', borderColor: COLORS.info },
  neutral: { backgroundColor: COLORS.gray[100], borderColor: COLORS.gray[300] },
});
