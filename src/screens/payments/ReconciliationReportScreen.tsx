/**
 * Reconciliation report of a period (RECONCILE_PAYMENTS): matched, unmatched,
 * ignored, short and excess amounts, with CSV export. Online-only.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ScreenHeader, { HeaderTextButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import LabelledInput from '../../components/payments/LabelledInput';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { exportReconciliationReport, getReconciliationReport } from '../../services/api/paymentsApi';
import type { ReconciliationPaymentReport, ReconciliationSide } from '../../types/payments';
import { exportCsv } from '../../utils/csvExport';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import { defaultPeriod, Period, PeriodErrors, reportFileName, validatePeriod } from '../../utils/reconciliation';

const TAG = 'ReconciliationReportScreen';

const GROUPS = [
  { key: 'matched', label: 'Matched' },
  { key: 'unmatched', label: 'Unmatched' },
  { key: 'ignored', label: 'Ignored' },
] as const;

function Side({ title, side }: { title: string; side: ReconciliationSide }) {
  return (
    <View style={shared.panel}>
      <Text style={shared.title}>{title}</Text>
      {GROUPS.map(({ key, label }) => (
        <View key={key} style={styles.line}>
          <Text style={[shared.value, shared.flex]}>{label}</Text>
          <Text style={[shared.value, styles.count]}>{side[key].count}</Text>
          <Text style={[shared.value, styles.amount]}>{formatPaise(side[key].amountPaise)}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ReconciliationReportScreen({ onBack }: { onBack: () => void }) {
  const { isOffline } = useOffline();
  const [draft, setDraft] = useState<Period>(() => defaultPeriod());
  const [errors, setErrors] = useState<PeriodErrors>({});
  const [report, setReport] = useState<ReconciliationPaymentReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  /** The period last asked for; this month at first */
  const shownPeriod = useRef(draft);

  useRefreshPaymentsConfigOnFocus();

  const load = useCallback(async (period: Period) => {
    const current = requestId.current + 1;
    requestId.current = current;
    shownPeriod.current = period;
    setIsLoading(true);
    setError(null);
    setReport(null);
    try {
      const outcome = await getReconciliationReport(period.from, period.to);
      if (current !== requestId.current) return;
      if (outcome.kind === 'error') setError(outcome.error.message);
      else setReport(outcome.data);
    } catch (err) {
      logger.error(TAG, 'Loading the reconciliation report failed', err);
      if (current === requestId.current) setError(describeUnexpectedEventError(err));
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, []);

  const show = () => {
    const result = validatePeriod(draft, true);
    setErrors(result.errors);
    if (Object.keys(result.errors).length === 0) void load(result.period);
  };

  // This month is shown at once, and the same period again when the connection returns.
  useEffect(() => {
    if (!isOffline) void load(shownPeriod.current);
  }, [isOffline, load]);

  const exportReport = async () => {
    if (!report) return;
    setIsExporting(true);
    setError(null);
    try {
      // The period of the report shown, not of the form.
      const outcome = await exportReconciliationReport(report.from, report.to);
      if (outcome.kind === 'error') {
        setError(outcome.error.message);
        return;
      }
      await exportCsv(reportFileName(report), outcome.data);
    } catch (err) {
      logger.error(TAG, 'Exporting the reconciliation report failed', err);
      setError('The CSV file could not be exported.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <View style={shared.container}>
      <ScreenHeader
        title="Reconciliation report"
        onBack={onBack}
        right={<HeaderTextButton busy={isExporting} disabled={!report || isOffline} label="Export" onPress={() => void exportReport()} />}
      />
      <ScrollView contentContainerStyle={shared.content} keyboardShouldPersistTaps="handled">
        {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
        {error ? <StatusBanner kind="error" message={error} primaryAction={{ label: 'Retry', onPress: show }} /> : null}
        <View style={[shared.row, styles.dates]}>
          <LabelledInput
            error={errors.from}
            label="Statement lines from"
            onChangeText={(from) => setDraft((current) => ({ ...current, from }))}
            onSubmitEditing={show}
            placeholder="YYYY-MM-DD"
            value={draft.from}
          />
          <LabelledInput
            error={errors.to}
            label="To"
            onChangeText={(to) => setDraft((current) => ({ ...current, to }))}
            onSubmitEditing={show}
            placeholder="YYYY-MM-DD"
            value={draft.to}
          />
          <TouchableOpacity accessibilityRole="button" disabled={isOffline} onPress={show} style={[shared.button, isOffline && shared.disabled]}>
            <Text style={shared.buttonText}>Show</Text>
          </TouchableOpacity>
        </View>
        {isLoading ? <ActivityIndicator color={COLORS.primary} /> : null}
        {report ? (
          <>
            <Text style={shared.muted}>{report.from} to {report.to}</Text>
            <Side side={report.credits} title="Money received (credits)" />
            <Side side={report.debits} title="Money paid out (debits)" />
            <View style={shared.panel}>
              <Text style={shared.title}>Differences on matched lines</Text>
              <Text style={shared.value}>Short {formatPaise(report.shortPaise)}</Text>
              <Text style={shared.value}>Excess {formatPaise(report.excessPaise)}</Text>
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  dates: { alignItems: 'flex-end', marginBottom: 10 },
  line: { flexDirection: 'row', gap: 8 },
  count: { textAlign: 'right', width: 60 },
  amount: { textAlign: 'right', width: 130 },
});
