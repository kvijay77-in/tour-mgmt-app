/**
 * One bank statement line with its suggestions or match and the actions it
 * allows. Targets are described only when the section is opened.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import { getPaymentOrder, getSettlement } from '../../services/api/paymentsApi';
import type { BankLine, BankMatchTarget } from '../../types/payments';
import {
  canIgnore,
  canMatch,
  canUnmatch,
  describeOrderTarget,
  isCredit,
  lineAmountPaise,
  MatchCandidate,
  settlementCandidate,
  TARGET_TYPE_LABELS,
  targetKey,
} from '../../utils/bankMatching';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import { BANK_LINE_STATUS_LABELS, BANK_LINE_TONES } from '../../utils/reconciliation';
import { reconciliationStyles as shared } from './reconciliationStyles';
import ToneBadge from './ToneBadge';

const TAG = 'BankLineCard';

async function describeTarget(target: BankMatchTarget): Promise<MatchCandidate | null> {
  if (target.type === 'SETTLEMENT') {
    const outcome = await getSettlement(target.id);
    return outcome.kind === 'success' ? settlementCandidate(outcome.data.settlement) : null;
  }
  const outcome = await getPaymentOrder(target.tourId, target.orderId);
  return outcome.kind === 'success' ? describeOrderTarget(outcome.data.order, target) : null;
}

interface TargetRowProps {
  target: BankMatchTarget;
  disabled: boolean;
  onOpen: (target: BankMatchTarget) => void;
  /** Suggestions only */
  onConfirm?: (target: BankMatchTarget, candidate: MatchCandidate | null) => void;
}

function TargetRow({ target, disabled, onOpen, onConfirm }: TargetRowProps) {
  const [candidate, setCandidate] = useState<MatchCandidate | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isCurrent = true;
    describeTarget(target)
      .then((found) => {
        if (isCurrent) setCandidate(found);
      })
      // The reference and "Open" remain.
      .catch((error) => logger.warn(TAG, 'Describing a match target failed', error))
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [target]);

  return (
    <View style={styles.target}>
      <Text style={shared.value}>
        {candidate ? `${candidate.title} · ${formatPaise(candidate.amountPaise)}` : TARGET_TYPE_LABELS[target.type]}
      </Text>
      <Text selectable style={shared.muted}>
        {isLoading ? 'Loading…' : candidate ? `${TARGET_TYPE_LABELS[target.type]} · ${candidate.detail}` : target.id}
      </Text>
      <View style={shared.row}>
        <TouchableOpacity accessibilityRole="button" onPress={() => onOpen(target)} style={shared.secondaryButton}>
          <Text style={shared.secondaryText}>Open</Text>
        </TouchableOpacity>
        {onConfirm ? (
          <TouchableOpacity
            accessibilityRole="button"
            disabled={disabled || isLoading}
            onPress={() => onConfirm(target, candidate)}
            style={[shared.button, (disabled || isLoading) && shared.disabled]}
          >
            <Text style={shared.buttonText}>Confirm</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

interface Props {
  line: BankLine;
  disabled: boolean;
  onConfirmSuggestion: (line: BankLine, target: BankMatchTarget, candidate: MatchCandidate | null) => void;
  onMatch: (line: BankLine) => void;
  onUnmatch: (line: BankLine) => void;
  onIgnore: (line: BankLine) => void;
  onOpenTarget: (target: BankMatchTarget) => void;
}

export default function BankLineCard({
  line, disabled, onConfirmSuggestion, onMatch, onUnmatch, onIgnore, onOpenTarget,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const suggestions = line.matchStatus === 'SUGGESTED' ? line.suggestions ?? [] : [];
  const targets = suggestions.length > 0 ? suggestions : line.matchedTo;
  const ignoredReason = line.matchStatus === 'IGNORED'
    ? [...line.history].reverse().find((entry) => entry.action === 'IGNORED')?.reason
    : null;

  const action = (label: string, onPress: () => void) => (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[shared.secondaryButton, disabled && shared.disabled]}
    >
      <Text style={shared.secondaryText}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={shared.panel}>
      <View style={shared.spread}>
        <Text style={[shared.title, shared.flex]}>
          {formatPaise(lineAmountPaise(line))} {isCredit(line) ? 'credit' : 'debit'}
        </Text>
        <ToneBadge label={BANK_LINE_STATUS_LABELS[line.matchStatus]} tone={BANK_LINE_TONES[line.matchStatus]} />
      </View>
      <Text style={shared.muted}>{[line.date, line.type, `row ${line.row}`].filter(Boolean).join(' · ')}</Text>
      <Text selectable style={shared.value}>{line.description}</Text>
      {line.extractedRef ? <Text selectable style={shared.muted}>Reference {line.extractedRef}</Text> : null}
      {ignoredReason ? <Text style={shared.muted}>Ignored: {ignoredReason}</Text> : null}

      {targets.length > 0 ? (
        <>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            onPress={() => setIsOpen((open) => !open)}
            style={styles.toggle}
          >
            <Text style={shared.secondaryText}>
              {suggestions.length > 0 ? `Suggestions (${targets.length})` : `Matched to (${targets.length})`}
              {isOpen ? ' ▲' : ' ▼'}
            </Text>
          </TouchableOpacity>
          {isOpen ? targets.map((target) => (
            <TargetRow
              disabled={disabled}
              key={targetKey(target)}
              onConfirm={suggestions.length > 0
                ? (chosen, candidate) => onConfirmSuggestion(line, chosen, candidate)
                : undefined}
              onOpen={onOpenTarget}
              target={target}
            />
          )) : null}
        </>
      ) : null}

      <View style={shared.row}>
        {canMatch(line) ? action('Match…', () => onMatch(line)) : null}
        {canIgnore(line) ? action('Ignore', () => onIgnore(line)) : null}
        {canUnmatch(line) ? action(line.matchStatus === 'IGNORED' ? 'Stop ignoring' : 'Unmatch', () => onUnmatch(line)) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 36 },
  target: { borderLeftColor: COLORS.border, borderLeftWidth: 2, gap: 4, paddingLeft: 10, paddingVertical: 4 },
});
