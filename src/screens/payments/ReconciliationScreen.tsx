/**
 * Entry to reconciliation (RECONCILE_PAYMENTS): settlements, bank statements,
 * lines, formats and the period report.
 * See docs/design/payments.md § Reconciliation.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import ScreenHeader from '../../components/common/ScreenHeader';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import { COLORS } from '../../constants/colors';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';

export type ReconciliationRoute =
  | 'Settlements'
  | 'BankUploads'
  | 'BankLines'
  | 'BankFormats'
  | 'ReconciliationReport';

const ITEMS: {
  route: ReconciliationRoute;
  title: string;
  description: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
}[] = [
  { route: 'BankUploads', title: 'Bank uploads', description: 'Upload a statement and follow its processing', icon: 'upload-file' },
  { route: 'BankLines', title: 'Bank lines', description: 'Confirm, match or ignore statement lines', icon: 'playlist-add-check' },
  { route: 'Settlements', title: 'Settlements', description: 'What the gateway paid out', icon: 'payments' },
  { route: 'ReconciliationReport', title: 'Report', description: 'Matched and unmatched amounts for a period', icon: 'summarize' },
  { route: 'BankFormats', title: 'Bank formats', description: 'How each bank’s CSV file is read', icon: 'table-chart' },
];

interface Props {
  onClose: () => void;
  onOpen: (route: ReconciliationRoute) => void;
}

export default function ReconciliationScreen({ onClose, onOpen }: Props) {
  useRefreshPaymentsConfigOnFocus();

  return (
    <View style={shared.container}>
      <ScreenHeader title="Reconciliation" backIcon="home" onBack={onClose} />
      <ScrollView contentContainerStyle={shared.content}>
        {ITEMS.map((item) => (
          <TouchableOpacity
            accessibilityRole="button"
            key={item.route}
            onPress={() => onOpen(item.route)}
            style={[shared.panel, styles.item]}
          >
            <MaterialIcons color={COLORS.primary} name={item.icon} size={24} />
            <View style={shared.flex}>
              <Text style={shared.title}>{item.title}</Text>
              <Text style={shared.muted}>{item.description}</Text>
            </View>
            <MaterialIcons color={COLORS.textSecondary} name="chevron-right" size={24} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { alignItems: 'center', flexDirection: 'row', gap: 12 },
});
