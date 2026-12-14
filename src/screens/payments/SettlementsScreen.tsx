/**
 * Gateway settlements (RECONCILE_PAYMENTS): filter by date and bank match,
 * open one for its lines. Online-only.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import FilterChips from '../../components/payments/FilterChips';
import LabelledInput from '../../components/payments/LabelledInput';
import ListFooter from '../../components/payments/ListFooter';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import ToneBadge from '../../components/payments/ToneBadge';
import { usePagedList } from '../../components/payments/usePagedList';
import { COLORS } from '../../constants/colors';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { listSettlements } from '../../services/api/paymentsApi';
import type { Settlement, SettlementBankMatchStatus, SettlementQuery } from '../../types/payments';
import { formatPaise } from '../../utils/money';
import { BANK_MATCH_LABELS, BANK_MATCH_TONES, Period, PeriodErrors, validatePeriod } from '../../utils/reconciliation';

const PAGE_SIZE = 50;

const STATUS_OPTIONS = (Object.keys(BANK_MATCH_LABELS) as SettlementBankMatchStatus[])
  .map((value) => ({ value, label: BANK_MATCH_LABELS[value] }));

const settlementKey = (item: Settlement) => item.settlementId;

interface Props {
  onBack: () => void;
  onOpenSettlement: (settlementId: string) => void;
}

export default function SettlementsScreen({ onBack, onOpenSettlement }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const { isOffline } = useOffline();

  const [draft, setDraft] = useState<Period>({ from: '', to: '' });
  const [errors, setErrors] = useState<PeriodErrors>({});
  const [filters, setFilters] = useState<Pick<SettlementQuery, 'from' | 'to' | 'status'>>({});

  useRefreshPaymentsConfigOnFocus();

  const fetchPage = useCallback(async (nextToken?: string) => {
    const outcome = await listSettlements({ ...filters, limit: PAGE_SIZE, nextToken });
    return outcome.kind === 'error'
      ? outcome
      : { kind: 'success' as const, data: { items: outcome.data.settlements, nextToken: outcome.data.nextToken } };
  }, [filters]);
  const list = usePagedList(fetchPage, settlementKey);

  const applyPeriod = () => {
    const result = validatePeriod(draft, false);
    setErrors(result.errors);
    if (Object.keys(result.errors).length === 0) setFilters((current) => ({ ...current, ...result.period }));
  };

  const amounts = (item: Settlement) => [item.grossPaise, item.feesPaise, item.taxPaise, item.netPaise];

  const renderItem = ({ item }: { item: Settlement }) => (
    <TouchableOpacity
      accessibilityLabel={`Open settlement ${item.providerRef}`}
      accessibilityRole="button"
      onPress={() => onOpenSettlement(item.settlementId)}
      style={isDesktop ? styles.tableRow : shared.panel}
    >
      {isDesktop ? (
        <>
          <Text style={[shared.value, styles.colDate]}>{item.date}</Text>
          <View style={shared.flex}>
            <Text style={shared.value}>{item.providerRef}</Text>
            <Text style={shared.muted}>{item.utr ? `UTR ${item.utr}` : 'No UTR'}</Text>
          </View>
          {amounts(item).map((value, index) => (
            <Text key={index} style={[shared.value, styles.colAmount]}>{formatPaise(value)}</Text>
          ))}
          <View style={styles.colStatus}>
            <ToneBadge label={BANK_MATCH_LABELS[item.bankMatchStatus]} tone={BANK_MATCH_TONES[item.bankMatchStatus]} />
          </View>
        </>
      ) : (
        <>
          <View style={shared.spread}>
            <Text style={[shared.title, shared.flex]}>{item.providerRef}</Text>
            <Text style={shared.title}>{formatPaise(item.netPaise)}</Text>
          </View>
          <Text style={shared.muted}>{[item.date, item.utr ? `UTR ${item.utr}` : ''].filter(Boolean).join(' · ')}</Text>
          <Text style={shared.muted}>
            Gross {formatPaise(item.grossPaise)} · Fees {formatPaise(item.feesPaise)} · Tax {formatPaise(item.taxPaise)}
          </Text>
          <ToneBadge label={BANK_MATCH_LABELS[item.bankMatchStatus]} tone={BANK_MATCH_TONES[item.bankMatchStatus]} />
        </>
      )}
    </TouchableOpacity>
  );

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
      {list.error ? (
        <StatusBanner kind="error" message={list.error} primaryAction={{ label: 'Retry', onPress: () => void list.load() }} />
      ) : null}
      <FilterChips
        label="Bank statement"
        onChange={(status) => setFilters((current) => ({ ...current, status: status || undefined }))}
        options={STATUS_OPTIONS}
        value={filters.status ?? ''}
      />
      <View style={[shared.row, styles.dates]}>
        <LabelledInput
          error={errors.from}
          label="Settled from"
          onChangeText={(from) => setDraft((current) => ({ ...current, from }))}
          onSubmitEditing={applyPeriod}
          placeholder="YYYY-MM-DD"
          value={draft.from}
        />
        <LabelledInput
          error={errors.to}
          label="Settled to"
          onChangeText={(to) => setDraft((current) => ({ ...current, to }))}
          onSubmitEditing={applyPeriod}
          placeholder="YYYY-MM-DD"
          value={draft.to}
        />
        <TouchableOpacity accessibilityRole="button" onPress={applyPeriod} style={shared.button}>
          <Text style={shared.buttonText}>Apply</Text>
        </TouchableOpacity>
      </View>
      {isDesktop && list.items.length > 0 ? (
        <View style={styles.tableRow}>
          <Text style={[shared.muted, styles.colDate]}>Date</Text>
          <Text style={[shared.muted, shared.flex]}>Reference</Text>
          {['Gross', 'Fees', 'Tax', 'Net'].map((label) => (
            <Text key={label} style={[shared.muted, styles.colAmount]}>{label}</Text>
          ))}
          <Text style={[shared.muted, styles.colStatus]}>Bank statement</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={shared.container}>
      <ScreenHeader
        title="Settlements"
        onBack={onBack}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={list.isLoading || isOffline} icon="refresh" onPress={() => void list.load()} />}
      />
      <FlatList
        contentContainerStyle={shared.content}
        data={list.items}
        keyboardShouldPersistTaps="handled"
        keyExtractor={settlementKey}
        ListEmptyComponent={list.isLoading ? null : <Text style={shared.empty}>No settlements found.</Text>}
        ListFooterComponent={(
          <ListFooter isLoading={list.isLoading} nextToken={list.nextToken} onLoadMore={(token) => void list.load(token)} />
        )}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={list.isLoading} onRefresh={() => void list.load()} />}
        renderItem={renderItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dates: { alignItems: 'flex-end', marginBottom: 10 },
  tableRow: {
    alignItems: 'center',
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    paddingVertical: 8,
  },
  colDate: { width: 95 },
  colAmount: { textAlign: 'right', width: 105 },
  colStatus: { width: 140 },
});
