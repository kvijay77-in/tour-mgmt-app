/** Everything that happened to a payment order, oldest first. */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import type { TimelineLine } from '../../utils/paymentPresentation';

export default function PaymentTimeline({ lines }: { lines: TimelineLine[] }) {
  if (lines.length === 0) return <Text style={styles.muted}>No activity recorded.</Text>;
  return (
    <View>
      {lines.map((line) => (
        <View key={line.key} style={styles.entry}>
          <Text style={styles.title}>{line.title}</Text>
          <Text style={styles.muted}>{line.when} · {line.actor}</Text>
          {line.change ? <Text style={styles.detail}>{line.change}</Text> : null}
          {line.details.map((detail) => <Text key={detail} style={styles.detail}>{detail}</Text>)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { borderLeftColor: COLORS.primary, borderLeftWidth: 2, marginBottom: 10, paddingLeft: 10 },
  title: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  detail: { color: COLORS.textPrimary, fontSize: 13 },
});
