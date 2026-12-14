/**
 * One applicant: details, answers, status history and the available actions.
 * Side drawer on wide screens, full screen sheet below.
 */

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { getApplicant } from '../../services/api/applicantsApi';
import type { Applicant, ApplicantStatusHistoryEntry } from '../../types/models';
import type { ApplicantAction, ApplicantInputLine } from '../../utils/applicantActions';
import { ApplicantPaymentLine, paymentLineStatus } from '../../utils/applicantPayments';
import { APPLICANT_STATUS_COLORS, applicantStatusLabel } from '../../utils/applicantStatus';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import type { ApplicantPayable } from '../../utils/offlinePayment';
import ToneBadge from '../payments/ToneBadge';

const TAG = 'ApplicantDetailPanel';

/** The applicants this one named (e.g. roommate), marking mutual choices. */
export function ParticipantRefList({
  applicant,
  names,
}: {
  applicant: Pick<Applicant, 'participantRefs'>;
  names: ReadonlyMap<string, string>;
}) {
  const refs = applicant.participantRefs ?? [];
  if (refs.length === 0) return <Text style={styles.value}>—</Text>;
  return (
    <View>
      {refs.map((ref) => (
        <View key={`${ref.activityId}|${ref.fieldKey}`} style={styles.refRow}>
          <Text style={styles.value}>{[ref.value, names.get(ref.value)].filter(Boolean).join(' ')}</Text>
          {ref.mutual ? <Text style={styles.mutual}>Mutual</Text> : null}
        </View>
      ))}
    </View>
  );
}

export function ApplicantStatusPill({ status }: { status: Applicant['status'] }) {
  const color = APPLICANT_STATUS_COLORS[status] ?? COLORS.textSecondary;
  return <Text style={[styles.pill, { borderColor: color, color }]}>{applicantStatusLabel(status)}</Text>;
}

interface Props {
  tourId: string;
  applicant: Applicant;
  names: ReadonlyMap<string, string>;
  inputs: readonly ApplicantInputLine[];
  actions: readonly ApplicantAction[];
  isDesktop: boolean;
  onAction: (action: ApplicantAction) => void;
  onClose: () => void;
  /** Fee and add-ons with their payment status */
  payments?: readonly ApplicantPaymentLine[];
  /** False while the payment status is not known */
  paymentStatusKnown?: boolean;
  paymentStatusFailed?: boolean;
  onRecordPayment?: (payable: ApplicantPayable) => void;
  onViewOrder?: (orderId: string) => void;
  /** Dialogs opened from the panel, rendered inside it */
  children?: React.ReactNode;
}

export default function ApplicantDetailPanel({
  tourId,
  applicant,
  names,
  inputs,
  actions,
  isDesktop,
  onAction,
  onClose,
  payments = [],
  paymentStatusKnown = false,
  paymentStatusFailed = false,
  onRecordPayment,
  onViewOrder,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const { getAppUserDisplayName } = useNameDirectory();
  const [history, setHistory] = useState<ApplicantStatusHistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const { preRegistrationId, statusUpdatedAt } = applicant;

  useEffect(() => {
    let current = true;
    setHistory(null);
    setHistoryError(false);
    getApplicant(tourId, preRegistrationId)
      .then((outcome) => {
        if (!current) return;
        if (outcome.kind === 'success') setHistory(outcome.data.statusHistory ?? []);
        else setHistoryError(true);
      })
      .catch((error) => {
        logger.warn(TAG, 'Loading status history failed', error);
        if (current) setHistoryError(true);
      });
    return () => {
      current = false;
    };
  }, [tourId, preRegistrationId, statusUpdatedAt]);

  const field = (label: string, value: string | null | undefined) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value || '—'}</Text>
    </View>
  );

  const content = (
    <View style={[styles.panel, isDesktop ? styles.panelDesktop : styles.panelMobile, { paddingTop: isDesktop ? 0 : insets.top }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={styles.title} numberOfLines={1}>{applicant.preRegistrationId} · {applicant.name ?? 'Unknown'}</Text>
          <ApplicantStatusPill status={applicant.status} />
        </View>
        <TouchableOpacity accessibilityLabel="Close applicant" accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
          <MaterialIcons name="close" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 16 }]}>
        {actions.length > 0 ? (
          <View style={styles.actions}>
            {actions.map((action) => (
              <TouchableOpacity
                accessibilityRole="button"
                key={action.key}
                onPress={() => onAction(action)}
                style={styles.actionButton}
              >
                <Text style={styles.actionText}>{action.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {payments.length > 0 || paymentStatusFailed ? (
          <View style={styles.field}>
            <Text style={styles.sectionTitle}>Payments</Text>
            {paymentStatusFailed ? <Text style={styles.meta}>Payment status is not available.</Text> : null}
            {payments.map((line) => {
              const status = paymentLineStatus(line, paymentStatusKnown);
              const { order, payable } = line;
              return (
                <View key={line.key} style={styles.payableRow}>
                  <View style={styles.flex}>
                    <Text style={styles.value}>{line.name}</Text>
                    <Text style={styles.meta}>{formatPaise(line.amountPaise)}</Text>
                  </View>
                  {status ? <ToneBadge label={status.label} tone={status.tone} /> : null}
                  {order && onViewOrder ? (
                    <TouchableOpacity
                      accessibilityLabel={`View payment order for ${line.name}`}
                      accessibilityRole="link"
                      onPress={() => onViewOrder(order.orderId)}
                      style={styles.actionButton}
                    >
                      <Text style={styles.actionText}>View order</Text>
                    </TouchableOpacity>
                  ) : null}
                  {payable && onRecordPayment ? (
                    <TouchableOpacity
                      accessibilityLabel={`Record offline payment for ${line.name}`}
                      accessibilityRole="button"
                      onPress={() => onRecordPayment(payable)}
                      style={styles.actionButton}
                    >
                      <Text style={styles.actionText}>Record offline payment</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {field('Email', applicant.email)}
        {field('Personal code', applicant.personalCode ?? (applicant.missingPersonalCode ? 'Missing' : null))}
        {field('Rider ID', applicant.riderId)}
        {field('Applied', applicant.appliedAt?.slice(0, 10))}
        <View style={styles.field}>
          <Text style={styles.label}>Roommate</Text>
          <ParticipantRefList applicant={applicant} names={names} />
        </View>
        {inputs.map((line) => (
          <React.Fragment key={line.key}>{field(line.label, line.value)}</React.Fragment>
        ))}

        <Text style={styles.sectionTitle}>Status history</Text>
        {historyError ? <Text style={styles.value}>Not available.</Text> : null}
        {!historyError && !history ? <ActivityIndicator color={COLORS.primary} /> : null}
        {history?.map((entry, index) => (
          <View key={`${entry.at}|${index}`} style={styles.historyRow}>
            <Text style={styles.value}>{applicantStatusLabel(entry.status)}</Text>
            <Text style={styles.meta}>
              {new Date(entry.at).toLocaleString()} · {entry.source === 'RIDER' ? 'Rider' : getAppUserDisplayName(entry.by)}
            </Text>
            {entry.note ? <Text style={styles.meta}>{entry.note}</Text> : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );

  if (isDesktop) {
    return (
      <Modal animationType="fade" onRequestClose={onClose} transparent visible>
        <View style={styles.desktopOverlay}>
          <TouchableOpacity accessibilityLabel="Close applicant" activeOpacity={1} onPress={onClose} style={styles.flex} />
          {content}
        </View>
        {children}
      </Modal>
    );
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} visible>
      {content}
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  desktopOverlay: { backgroundColor: 'rgba(0, 0, 0, 0.35)', flex: 1, flexDirection: 'row' },
  flex: { flex: 1, minWidth: 0 },
  panel: { backgroundColor: COLORS.surface },
  panelDesktop: { borderLeftColor: COLORS.border, borderLeftWidth: 1, height: '100%', maxWidth: '100%', width: 440 },
  panelMobile: { flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    padding: 16,
  },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 4 },
  closeButton: { padding: 4 },
  body: { padding: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  actionButton: {
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  actionText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
  field: { marginBottom: 10 },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 2 },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  meta: { color: COLORS.textSecondary, fontSize: 12 },
  refRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mutual: {
    backgroundColor: COLORS.secondary,
    borderRadius: 8,
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '600',
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700', marginBottom: 6, marginTop: 8 },
  payableRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  historyRow: { borderTopColor: COLORS.borderLight, borderTopWidth: 1, paddingVertical: 6 },
});
