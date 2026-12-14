/**
 * One gateway settlement (RECONCILE_PAYMENTS): totals and each payment's or
 * refund's match result. Online-only.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import ToneBadge from '../../components/payments/ToneBadge';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { getSettlement } from '../../services/api/paymentsApi';
import type { SettlementDetail } from '../../types/payments';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import {
  BANK_MATCH_LABELS,
  BANK_MATCH_TONES,
  SETTLEMENT_LINE_LABELS,
  SETTLEMENT_RESULT_LABELS,
  SETTLEMENT_RESULT_TONES,
} from '../../utils/reconciliation';

const TAG = 'SettlementDetailScreen';

interface Props {
  settlementId: string;
  onBack: () => void;
  onOpenOrder: (tourId: string, orderId: string) => void;
}

export default function SettlementDetailScreen({ settlementId, onBack, onOpenOrder }: Props) {
  const { isOffline } = useOffline();
  const [settlement, setSettlement] = useState<SettlementDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useRefreshPaymentsConfigOnFocus();

  const load = useCallback(async () => {
    if (isOffline) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const outcome = await getSettlement(settlementId);
      if (outcome.kind === 'error') setError(outcome.error.message);
      else setSettlement(outcome.data.settlement);
    } catch (err) {
      logger.error(TAG, 'Loading a settlement failed', err);
      setError(describeUnexpectedEventError(err));
    } finally {
      setIsLoading(false);
    }
  }, [isOffline, settlementId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const shown = settlement?.settlementId === settlementId ? settlement : null;

  return (
    <View style={shared.container}>
      <ScreenHeader
        title="Settlement"
        onBack={onBack}
        right={<HeaderIconButton accessibilityLabel="Refresh" disabled={isLoading || isOffline} icon="refresh" onPress={() => void load()} />}
      />
      <ScrollView contentContainerStyle={shared.content}>
        {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
        {error ? <StatusBanner kind="error" message={error} primaryAction={{ label: 'Retry', onPress: () => void load() }} /> : null}
        {isLoading && !shown ? <ActivityIndicator color={COLORS.primary} /> : null}
        {shown ? (
          <>
            <View style={shared.panel}>
              <Text selectable style={shared.title}>{shown.providerRef}</Text>
              <Text selectable style={shared.muted}>
                {[shown.date, shown.provider, shown.utr ? `UTR ${shown.utr}` : ''].filter(Boolean).join(' · ')}
              </Text>
              <ToneBadge label={BANK_MATCH_LABELS[shown.bankMatchStatus]} tone={BANK_MATCH_TONES[shown.bankMatchStatus]} />
              <Text style={shared.value}>Gross {formatPaise(shown.grossPaise)}</Text>
              <Text style={shared.value}>Fees {formatPaise(shown.feesPaise)}</Text>
              <Text style={shared.value}>Tax {formatPaise(shown.taxPaise)}</Text>
              <Text style={shared.title}>Net {formatPaise(shown.netPaise)}</Text>
            </View>
            {shown.lines.map((line) => {
              const { tourId, orderId } = line;
              return (
                <View key={`${line.type}-${line.providerRef}`} style={shared.panel}>
                  <View style={shared.spread}>
                    <Text style={[shared.title, shared.flex]}>{SETTLEMENT_LINE_LABELS[line.type]}</Text>
                    <ToneBadge label={SETTLEMENT_RESULT_LABELS[line.result]} tone={SETTLEMENT_RESULT_TONES[line.result]} />
                  </View>
                  <Text selectable style={shared.muted}>{[line.providerRef, tourId].filter(Boolean).join(' · ')}</Text>
                  <Text style={shared.value}>
                    Gross {formatPaise(line.grossPaise)} · Fee {formatPaise(line.feePaise)} · Tax {formatPaise(line.taxPaise)} · Net {formatPaise(line.netPaise)}
                  </Text>
                  {tourId && orderId ? (
                    <View style={shared.row}>
                      <TouchableOpacity accessibilityRole="button" onPress={() => onOpenOrder(tourId, orderId)} style={shared.secondaryButton}>
                        <Text style={shared.secondaryText}>Open order</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
