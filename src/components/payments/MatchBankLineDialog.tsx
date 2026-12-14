/**
 * Manual match of a bank line: a settlement, one or more offline bank transfers,
 * or (for a debit) a refund made outside the gateway. Shows the selected total
 * against the line amount; a difference is allowed.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import { useTour } from '../../context/TourContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { listPaymentOrders, listSettlements, matchBankLine } from '../../services/api/paymentsApi';
import { listTours } from '../../services/api/tourApi';
import type { BankLine, PaymentOrder, Settlement } from '../../types/payments';
import {
  allowedTargetTypes,
  BankTargetType,
  isCredit,
  lineAmountPaise,
  MatchCandidate,
  matchTotals,
  orderCandidates,
  settlementCandidates,
  TARGET_TYPE_LABELS,
  targetKey,
  toggleSelection,
} from '../../utils/bankMatching';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import { MAX_SEARCH_LENGTH } from '../../utils/paymentPresentation';
import FilterChips from './FilterChips';
import ListFooter from './ListFooter';
import { reconciliationStyles as shared } from './reconciliationStyles';
import { usePagedList } from './usePagedList';

const TAG = 'MatchBankLineDialog';
const PAGE_SIZE = 100;

type Item = Settlement | PaymentOrder;

const itemKey = (item: Item) => ('settlementId' in item ? item.settlementId : item.orderId);

export interface MatchResult {
  kind: 'info' | 'error';
  message: string;
  line?: BankLine;
}

interface Props {
  line: BankLine;
  onClose: () => void;
  /** After an attempt to match; on an error the caller reloads. */
  onFinished: (result: MatchResult) => void;
}

export default function MatchBankLineDialog({ line, onClose, onFinished }: Props) {
  const { tour } = useTour();
  const types = allowedTargetTypes(line);
  const [type, setType] = useState<BankTargetType>(types[0]);
  const [tourId, setTourId] = useState(tour?.tourId ?? '');
  const [tours, setTours] = useState<{ value: string; label: string }[]>([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<MatchCandidate[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const fetchPage = useCallback(async (nextToken?: string) => {
    if (type === 'SETTLEMENT') {
      const outcome = await listSettlements({ limit: PAGE_SIZE, nextToken });
      return outcome.kind === 'error'
        ? outcome
        : { kind: 'success' as const, data: { items: outcome.data.settlements as Item[], nextToken: outcome.data.nextToken } };
    }
    if (!tourId) return { kind: 'success' as const, data: { items: [] as Item[], nextToken: null } };
    const outcome = await listPaymentOrders(tourId, {
      // A refunded payment may be on an expired or cancelled order; a transfer is on a paid one.
      status: type === 'OFFLINE_ATTEMPT' ? 'PAID' : undefined,
      q: query || undefined,
      limit: PAGE_SIZE,
      nextToken,
    });
    return outcome.kind === 'error'
      ? outcome
      : { kind: 'success' as const, data: { items: outcome.data.orders as Item[], nextToken: outcome.data.nextToken } };
  }, [query, tourId, type]);
  const list = usePagedList(fetchPage, itemKey);

  const candidates = useMemo(
    () => (type === 'SETTLEMENT'
      ? settlementCandidates(list.items.filter((item): item is Settlement => 'settlementId' in item))
      : orderCandidates(list.items.filter((item): item is PaymentOrder => 'orderId' in item), type)),
    [list.items, type],
  );

  useEffect(() => {
    let isCurrent = true;
    listTours(undefined, { includeCancelled: true })
      .then((found) => {
        if (isCurrent) setTours(found.map((item) => ({ value: item.tourId, label: item.name || item.tourId })));
      })
      // The selected tour can still be searched.
      .catch((error) => logger.warn(TAG, 'Tour choices unavailable', error));
    return () => {
      isCurrent = false;
    };
  }, []);

  const changeType = (next: BankTargetType) => {
    setType(next);
    setSelected([]);
  };

  const match = async () => {
    setIsSaving(true);
    let result: MatchResult;
    try {
      const outcome = await matchBankLine(line.lineId, selected.map((item) => item.target));
      result = outcome.kind === 'error'
        ? { kind: 'error', message: outcome.error.message }
        : { kind: 'info', message: 'The line was matched.', line: outcome.data.line };
    } catch (error) {
      logger.error(TAG, 'Matching a bank line failed', error);
      result = { kind: 'error', message: describeUnexpectedEventError(error) };
    }
    setIsSaving(false);
    onFinished(result);
  };

  const selectedKeys = new Set(selected.map((item) => targetKey(item.target)));
  const tourOptions = tourId && !tours.some((item) => item.value === tourId)
    ? [...tours, { value: tourId, label: tourId }]
    : tours;

  return (
    <Modal accessibilityViewIsModal animationType="fade" onRequestClose={onClose} transparent visible>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <Text style={shared.title}>
            Match the {formatPaise(lineAmountPaise(line))} {isCredit(line) ? 'credit' : 'debit'} of {line.date}
          </Text>
          <Text numberOfLines={3} style={shared.muted}>{line.description}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.body}>
            {types.length > 1 ? (
              <FilterChips
                includeAll={false}
                label="Match to"
                onChange={(value) => changeType(value || types[0])}
                options={types.map((value) => ({ value, label: TARGET_TYPE_LABELS[value] }))}
                value={type}
              />
            ) : null}
            {type !== 'SETTLEMENT' ? (
              <>
                <FilterChips includeAll={false} label="Tour" onChange={setTourId} options={tourOptions} value={tourId} />
                <View style={[shared.row, styles.search]}>
                  <TextInput
                    accessibilityLabel="Search payments"
                    maxLength={MAX_SEARCH_LENGTH}
                    onChangeText={setSearch}
                    onSubmitEditing={() => setQuery(search.trim())}
                    placeholder="Search name, ID or reference"
                    placeholderTextColor={COLORS.textDisabled}
                    returnKeyType="search"
                    style={[shared.input, shared.flex]}
                    value={search}
                  />
                  <TouchableOpacity accessibilityRole="button" onPress={() => setQuery(search.trim())} style={shared.secondaryButton}>
                    <Text style={shared.secondaryText}>Search</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
            {list.error ? <Text style={shared.errorText}>{list.error}</Text> : null}
            {candidates.map((candidate) => {
              const isSelected = selectedKeys.has(targetKey(candidate.target));
              return (
                <TouchableOpacity
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected }}
                  key={targetKey(candidate.target)}
                  onPress={() => setSelected((current) => toggleSelection(current, candidate))}
                  style={[styles.candidate, isSelected && styles.candidateSelected]}
                >
                  <View style={shared.spread}>
                    <Text style={[shared.value, shared.flex]}>{candidate.title}</Text>
                    <Text style={shared.value}>{formatPaise(candidate.amountPaise)}</Text>
                  </View>
                  <Text style={shared.muted}>{candidate.detail}</Text>
                </TouchableOpacity>
              );
            })}
            {!list.isLoading && candidates.length === 0 ? (
              <Text style={shared.empty}>Nothing to match here.</Text>
            ) : null}
            <ListFooter isLoading={list.isLoading} nextToken={list.nextToken} onLoadMore={(token) => void list.load(token)} />
          </ScrollView>
          <Text accessibilityLiveRegion="polite" style={shared.value}>{matchTotals(line, selected).message}</Text>
          <View style={[shared.row, styles.actions]}>
            <TouchableOpacity accessibilityRole="button" disabled={isSaving} onPress={onClose} style={shared.secondaryButton}>
              <Text style={shared.secondaryText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={isSaving || selected.length === 0}
              onPress={() => void match()}
              style={[shared.button, (isSaving || selected.length === 0) && shared.disabled]}
            >
              <Text style={shared.buttonText}>Match</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)', flex: 1, justifyContent: 'center', padding: 16 },
  dialog: { backgroundColor: COLORS.surface, borderRadius: 8, gap: 8, maxHeight: '90%', maxWidth: 640, padding: 16, width: '100%' },
  body: { flexGrow: 0, flexShrink: 1 },
  search: { marginBottom: 8 },
  candidate: { borderColor: COLORS.border, borderRadius: 6, borderWidth: 1, marginBottom: 6, padding: 8 },
  candidateSelected: { borderColor: COLORS.primary, borderWidth: 2 },
  actions: { justifyContent: 'flex-end' },
});
