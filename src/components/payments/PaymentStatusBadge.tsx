/** Status of a payment order and its flags. */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import type { PaymentDisplayStatus, PaymentFlag } from '../../types/payments';
import { FLAG_LABELS, labelFor, ORDER_STATUS_LABELS, statusTone } from '../../utils/paymentPresentation';
import ToneBadge from './ToneBadge';

interface Props {
  status: PaymentDisplayStatus;
  flags?: PaymentFlag[];
}

export default function PaymentStatusBadge({ status, flags = [] }: Props) {
  return (
    <View style={styles.row}>
      <ToneBadge label={labelFor(ORDER_STATUS_LABELS, status)} tone={statusTone(status)} />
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
  flag: { backgroundColor: COLORS.surface, borderColor: COLORS.danger, borderRadius: 4, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1 },
  flagText: { color: COLORS.textPrimary, fontSize: 11 },
});
