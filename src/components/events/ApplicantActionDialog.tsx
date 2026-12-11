/**
 * Confirms a staff action for one or more applicants, records it one applicant
 * at a time with progress, and lists the outcome of each.
 */

import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import { ApplicantActionResult, runApplicantAction } from '../../services/api/applicantsApi';
import type { Applicant } from '../../types/models';
import type { ApplicantAction } from '../../utils/applicantActions';
import StatusBanner from './StatusBanner';

interface Props {
  tourId: string;
  action: ApplicantAction;
  /** In the order they are recorded */
  targets: readonly Applicant[];
  /** Preview for allocations: null when the IDs are used up, undefined when unknown */
  nextRiderId?: string | null;
  /** Absent when the user cannot maintain personal codes */
  onOpenPersonalCodes?: () => void;
  /** Called once all records have been attempted */
  onFinished: () => void;
  onClose: () => void;
}

export default function ApplicantActionDialog({
  tourId,
  action,
  targets,
  nextRiderId,
  onOpenPersonalCodes,
  onFinished,
  onClose,
}: Props) {
  const [results, setResults] = useState<ApplicantActionResult[]>([]);
  const [phase, setPhase] = useState<'confirm' | 'running' | 'done'>('confirm');
  const [manualRiderId, setManualRiderId] = useState('');
  // The list is reloaded afterwards, so keep what was confirmed.
  const [rows] = useState(() => [...targets]);

  const isAllocation = action.kind === 'allocate';
  const missingCodes = isAllocation ? rows.filter((item) => item.missingPersonalCode).length : 0;
  const names = new Map(rows.map((item) => [item.preRegistrationId, item.name ?? '']));
  const failed = results.filter((item) => !item.ok).length;

  const run = async () => {
    setPhase('running');
    await runApplicantAction(tourId, action, rows.map((item) => item.preRegistrationId), {
      manualRiderId: isAllocation && rows.length === 1 ? manualRiderId : undefined,
      onResult: (result) => setResults((current) => [...current, result]),
    });
    setPhase('done');
    onFinished();
  };

  const close = () => {
    if (phase !== 'running') onClose();
  };

  return (
    <Modal animationType="fade" onRequestClose={close} transparent visible>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <Text style={styles.title}>{action.label}</Text>
          <Text style={styles.message}>
            {phase === 'confirm'
              ? `Record for ${rows.length} applicant(s)? This cannot be cancelled afterwards.`
              : phase === 'running'
                ? `Recording ${results.length} of ${rows.length}…`
                : `${results.length - failed} succeeded, ${failed} failed.`}
          </Text>

          {phase !== 'confirm' ? (
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: rows.length, now: results.length }}
              style={styles.track}
            >
              <View style={[styles.fill, { width: `${(results.length / Math.max(rows.length, 1)) * 100}%` }]} />
            </View>
          ) : null}

          <ScrollView style={styles.list}>
            {phase === 'confirm'
              ? rows.map((item) => (
                <Text key={item.preRegistrationId} style={styles.rowText}>
                  {item.preRegistrationId} · {item.name ?? 'Unknown'}
                </Text>
              ))
              : results.map((result) => (
                <View key={result.preRegistrationId} style={styles.resultRow}>
                  <MaterialIcons
                    name={result.ok ? 'check-circle' : 'error-outline'}
                    size={16}
                    color={result.ok ? COLORS.success : COLORS.danger}
                  />
                  <Text style={[styles.rowText, styles.flex]}>
                    {result.preRegistrationId} · {names.get(result.preRegistrationId)}
                    {result.ok ? (result.riderId ? ` → ${result.riderId}` : '') : ` — ${result.message}`}
                  </Text>
                </View>
              ))}
          </ScrollView>

          {phase === 'confirm' && isAllocation ? (
            <View style={styles.allocation}>
              {nextRiderId === null ? (
                <StatusBanner kind="warning" message="This tour has no Rider IDs left." />
              ) : nextRiderId ? (
                <Text style={styles.message}>Next Rider ID: {nextRiderId}</Text>
              ) : null}
              {rows.length === 1 ? (
                <TextInput
                  accessibilityLabel="Manual Rider ID (optional)"
                  autoCapitalize="characters"
                  onChangeText={(value) => setManualRiderId(value.toUpperCase())}
                  placeholder="Manual Rider ID (optional)"
                  placeholderTextColor={COLORS.textDisabled}
                  style={styles.input}
                  value={manualRiderId}
                />
              ) : null}
              {missingCodes > 0 ? (
                <StatusBanner
                  kind="warning"
                  message={`${missingCodes} applicant(s) have no personal code. Rider IDs can still be allocated.`}
                  primaryAction={onOpenPersonalCodes
                    ? { label: 'Personal codes', onPress: onOpenPersonalCodes }
                    : undefined}
                />
              ) : null}
            </View>
          ) : null}

          <View style={styles.actions}>
            {phase !== 'running' ? (
              <TouchableOpacity accessibilityRole="button" onPress={close} style={styles.secondaryButton}>
                <Text style={styles.secondaryText}>{phase === 'done' ? 'Close' : 'Back'}</Text>
              </TouchableOpacity>
            ) : null}
            {phase === 'confirm' ? (
              <TouchableOpacity accessibilityRole="button" onPress={() => void run()} style={styles.primaryButton}>
                <Text style={styles.primaryText}>{action.label}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  dialog: { backgroundColor: COLORS.surface, borderRadius: 12, maxHeight: '90%', maxWidth: 520, padding: 20, width: '100%' },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
  message: { color: COLORS.textSecondary, fontSize: 14, marginTop: 6 },
  track: { backgroundColor: COLORS.gray[200], borderRadius: 4, height: 8, marginTop: 12, overflow: 'hidden' },
  fill: { backgroundColor: COLORS.primary, height: 8 },
  list: { flexGrow: 0, marginTop: 12, maxHeight: 260 },
  rowText: { color: COLORS.textPrimary, fontSize: 13, paddingVertical: 2 },
  resultRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  flex: { flex: 1 },
  allocation: { marginTop: 8 },
  input: {
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    marginTop: 8,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  actions: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end', marginTop: 16 },
  secondaryButton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 14 },
  secondaryText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
  },
  primaryText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
});
