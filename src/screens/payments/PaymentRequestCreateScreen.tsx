/**
 * New payment request for the selected tour (MANAGE_PAYMENTS): choose tour
 * riders or applicants, the title, amount, expiry and notes, and confirm the
 * total. Web-first: form beside the list; stacked on narrow screens.
 * Online-only. See docs/design/payments.md § Requests and reminders.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderTextButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import FilterChips from '../../components/payments/FilterChips';
import { COLORS } from '../../constants/colors';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useOffline } from '../../context/OfflineContext';
import { useTour } from '../../context/TourContext';
import { listAllApplicants } from '../../services/api/applicantsApi';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { listTourRiderNames } from '../../services/api/nameDirectoryApi';
import DatePickerField from '../../components/common/DatePickerField';
import { createPaymentRequests, getPaymentSettings } from '../../services/api/paymentsApi';
import { ParticipantScope } from '../../types/models';
import type { CreatePaymentRequestsRequest } from '../../types/payments';
import { createActionKeys } from '../../utils/idempotency';
import { logger } from '../../utils/logger';
import { formatPaise } from '../../utils/money';
import {
  buildPaymentRequest,
  EMPTY_REQUEST_DRAFT,
  filterParticipants,
  MAX_NOTES_LENGTH,
  MAX_PARTICIPANTS,
  MAX_TITLE_LENGTH,
  participantKey,
  PaymentRequestDraft,
  PaymentRequestErrors,
  RequestParticipant,
  validatePaymentRequest,
} from '../../utils/paymentRequests';

const TAG = 'PaymentRequestCreateScreen';

const TYPE_OPTIONS = [
  { value: 'TOUR_RIDER' as const, label: 'Tour riders' },
  { value: 'APPLICANT' as const, label: 'Applicants' },
];

interface Props {
  /** Also called once the requests are created */
  onBack: () => void;
}

async function loadRiders(tourId: string): Promise<RequestParticipant[]> {
  const riders = await listTourRiderNames(tourId);
  return riders.map((rider) => ({
    participantType: 'TOUR_RIDER',
    participantId: rider.riderId,
    name: rider.name ?? 'Unknown',
  }));
}

async function loadApplicants(tourId: string): Promise<RequestParticipant[]> {
  const outcome = await listAllApplicants(tourId);
  if (outcome.kind === 'error') throw new Error(outcome.error.message);
  return outcome.data.items.map((applicant) => ({
    participantType: 'APPLICANT',
    participantId: applicant.preRegistrationId,
    name: applicant.name ?? 'Unknown',
  }));
}

function Field({ label, value, error, placeholder, maxLength, multiline, onChangeText }: {
  label: string;
  value: string;
  error?: string;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textDisabled}
        style={[styles.input, multiline && styles.inputMultiline, error ? styles.inputError : null]}
        value={value}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export default function PaymentRequestCreateScreen({ onBack }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const tourId = tour?.tourId;

  const [participants, setParticipants] = useState<RequestParticipant[]>([]);
  const [maxAmountPaise, setMaxAmountPaise] = useState<number | null>(null);
  const [type, setType] = useState<ParticipantScope>('TOUR_RIDER');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState<PaymentRequestDraft>(EMPTY_REQUEST_DRAFT);
  const [errors, setErrors] = useState<PaymentRequestErrors>({});
  const [pending, setPending] = useState<CreatePaymentRequestsRequest | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const keyFor = useRef(createActionKeys()).current;
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const current = requestId.current + 1;
    requestId.current = current;
    if (!tourId || isOffline) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setFailure(null);
    const results = await Promise.allSettled([loadRiders(tourId), loadApplicants(tourId)]);
    if (current !== requestId.current) return;
    const loaded: RequestParticipant[] = [];
    results.forEach((result) => {
      if (result.status === 'fulfilled') {
        loaded.push(...result.value);
      } else {
        // A tour may have riders but no applications, or the reverse.
        logger.warn(TAG, 'Participants unavailable', result.reason);
      }
    });
    if (results.every((result) => result.status === 'rejected')) {
      setFailure('The participants could not be loaded.');
    }
    setParticipants(loaded);
    try {
      const outcome = await getPaymentSettings();
      if (outcome.kind === 'success') setMaxAmountPaise(outcome.data.maxAmountPaise);
    } catch (error) {
      logger.warn(TAG, 'Maximum amount unavailable', error);
    }
    setIsLoading(false);
  }, [isOffline, tourId]);

  // IDs repeat across tours, so nothing carries over.
  useEffect(() => {
    setParticipants([]);
    setSearch('');
    setSelected(new Set());
    setDraft(EMPTY_REQUEST_DRAFT);
    setErrors({});
    setPending(null);
    setFailure(null);
  }, [tourId]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => filterParticipants(participants, type, search), [participants, type, search]);
  const chosen = useMemo(
    () => participants.filter((item) => selected.has(participantKey(item))),
    [participants, selected],
  );
  const allShownSelected = rows.length > 0 && rows.every((item) => selected.has(participantKey(item)));

  const toggle = (keys: string[], isSelected: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      keys.forEach((key) => {
        if (isSelected) next.delete(key);
        else next.add(key);
      });
      return next;
    });
    setErrors((current) => ({ ...current, participants: undefined }));
  };

  const edit = (change: Partial<PaymentRequestDraft>) => {
    setDraft((current) => ({ ...current, ...change }));
    setErrors((current) => Object.fromEntries(
      Object.entries(current).filter(([key]) => !(key in change)),
    ));
  };

  const confirm = () => {
    const found = validatePaymentRequest(draft, chosen.length, maxAmountPaise);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setFailure(null);
    setPending(buildPaymentRequest(draft, chosen));
  };

  const create = async () => {
    if (!pending || !tourId) return;
    setIsSaving(true);
    try {
      // The tour is part of the action: a key cannot be reused on another one.
      const outcome = await createPaymentRequests(tourId, pending, keyFor([tourId, pending]));
      if (outcome.kind === 'success') {
        setPending(null);
        onBack();
        return;
      }
      const unknown = outcome.error.details?.participants;
      const ids = Array.isArray(unknown)
        ? ` ${unknown.map((item) => (item as { participantId?: string }).participantId).join(', ')}`
        : '';
      setFailure(`${outcome.error.message}${ids}`);
    } catch (error) {
      logger.error(TAG, 'Creating payment requests failed', error);
      // Sending the same details again completes the batch without duplicates.
      setFailure(`${describeUnexpectedEventError(error)} Some requests may have been created. To finish without duplicates, press Create again here without changing anything.`);
    }
    setPending(null);
    setIsSaving(false);
  };

  const form = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
      {failure ? <StatusBanner kind="error" message={failure} /> : null}
      <Field error={errors.title} label="Title" maxLength={MAX_TITLE_LENGTH} onChangeText={(title) => edit({ title })} value={draft.title} />
      <Field error={errors.amount} label="Amount per participant (₹)" onChangeText={(amount) => edit({ amount })} value={draft.amount} />
      <DatePickerField error={errors.expiresOn} label="Payable until" onChange={(expiresOn) => edit({ expiresOn })} value={draft.expiresOn} />
      <Field error={errors.notes} label="Notes (optional)" maxLength={MAX_NOTES_LENGTH} multiline onChangeText={(notes) => edit({ notes })} value={draft.notes} />
    </View>
  );

  const listHeader = (
    <View>
      {isDesktop ? null : form}
      <Text style={styles.sectionTitle}>Participants</Text>
      <FilterChips includeAll={false} label="Choose from" onChange={(value) => setType(value || 'TOUR_RIDER')} options={TYPE_OPTIONS} value={type} />
      <TextInput
        accessibilityLabel="Search participants"
        onChangeText={setSearch}
        placeholder="Search name or ID"
        placeholderTextColor={COLORS.textDisabled}
        style={styles.input}
        value={search}
      />
      <Text style={[styles.muted, styles.count]}>{chosen.length} selected (at most {MAX_PARTICIPANTS})</Text>
      {errors.participants ? <Text style={styles.errorText}>{errors.participants}</Text> : null}
      {rows.length > 0 ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => toggle(rows.map(participantKey), allShownSelected)}
          style={styles.toggle}
        >
          <Text style={styles.link}>{allShownSelected ? 'Clear all shown' : `Select all shown (${rows.length})`}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="New payment request"
        showTourChip
        onBack={onBack}
        right={<HeaderTextButton busy={isSaving} disabled={isLoading || isOffline || !tourId} label="Create" onPress={confirm} />}
      />
      <View style={[styles.body, isDesktop && styles.columns]}>
        {isDesktop ? <ScrollView contentContainerStyle={styles.content} style={styles.formColumn}>{form}</ScrollView> : null}
        <FlatList
          contentContainerStyle={styles.content}
          data={rows}
          keyboardShouldPersistTaps="handled"
          keyExtractor={participantKey}
          ListEmptyComponent={isLoading
            ? <ActivityIndicator color={COLORS.primary} />
            : <Text style={styles.empty}>No participants to show.</Text>}
          ListHeaderComponent={listHeader}
          renderItem={({ item }) => {
            const key = participantKey(item);
            const checked = selected.has(key);
            return (
              <TouchableOpacity
                accessibilityLabel={`${item.participantId} ${item.name}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                onPress={() => toggle([key], checked)}
                style={styles.row}
              >
                <MaterialIcons
                  name={checked ? 'check-box' : 'check-box-outline-blank'}
                  size={22}
                  color={checked ? COLORS.primary : COLORS.textSecondary}
                />
                <Text style={styles.value}>{item.participantId} · {item.name}</Text>
              </TouchableOpacity>
            );
          }}
          style={styles.listColumn}
        />
      </View>

      <ConfirmDialog
        visible={pending !== null}
        title="Create payment requests?"
        message={pending
          ? `“${pending.title}”: ${formatPaise(pending.amountPaise)} each from ${pending.participants.length} participant(s), ${formatPaise(pending.amountPaise * pending.participants.length)} in total. Payable until the end of ${draft.expiresOn.trim()}.`
          : ''}
        confirmLabel="Create"
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSaving}
        onConfirm={() => void create()}
        onCancel={() => setPending(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  body: { flex: 1 },
  columns: { alignSelf: 'center', flexDirection: 'row', maxWidth: 1100, width: '100%' },
  formColumn: { flex: 1 },
  listColumn: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  field: { marginBottom: 10 },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  inputMultiline: { minHeight: 72, paddingVertical: 10, textAlignVertical: 'top' },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 8 },
  count: { marginTop: 8 },
  toggle: { justifyContent: 'center', minHeight: 40 },
  link: { color: COLORS.primary, fontSize: 14, fontWeight: '600' },
  row: {
    alignItems: 'center',
    borderBottomColor: COLORS.borderLight,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
  },
  value: { color: COLORS.textPrimary, flex: 1, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 4 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
});
