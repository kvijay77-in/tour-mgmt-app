/**
 * Applicants of the selected tour (MANAGE_APPLICANTS): filter, review and
 * record staff decisions, withdrawals and Rider ID allocation, singly or in
 * bulk. Web-first table with a list on narrow screens. Online-only.
 * See docs/design/events.md.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS } from '../../constants/colors';
import { EventMessageKind } from '../../constants/eventMessages';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig } from '../../context/PaymentsConfigContext';
import { useTour } from '../../context/TourContext';
import { listAllApplicants } from '../../services/api/applicantsApi';
import { describeUnexpectedEventError, listEvents, listOccurrences } from '../../services/api/eventsApi';
import { getTourIdSequenceRows } from '../../services/api/idSequenceApi';
import { getTourById } from '../../services/api/tourApi';
import {
  Applicant,
  ApplicantStatus,
  EventDefinition,
  OccurrenceStatus,
  Permission,
  UserRole,
} from '../../types/models';
import { AppStackParamList } from '../../types/navigation';
import {
  ApplicantAction,
  ApplicantEventContext,
  buildApplicantActions,
  canApply,
  describeInputs,
  filterApplicants,
  pickActiveOccurrence,
  targetsFor,
} from '../../utils/applicantActions';
import {
  activityNames,
  applicantPaymentLines,
  paymentLineDescription,
  paymentLineStatus,
} from '../../utils/applicantPayments';
import { APPLICANT_STATUS_LABELS, APPLICANT_STATUSES } from '../../utils/applicantStatus';
import { isApplicantEvent } from '../../utils/eventEffects';
import { getUtcToday } from '../../utils/eventWindows';
import { nextIdPreview, resolveIdFormats } from '../../utils/idFormat';
import { logger } from '../../utils/logger';
import { ApplicantPayable, applicantPayables } from '../../utils/offlinePayment';
import { hasPermission } from '../../utils/permissions';
import { allowsApplicantWrites } from '../../utils/tourSelection';
import ApplicantActionDialog from '../../components/events/ApplicantActionDialog';
import ApplicantDetailPanel, {
  ApplicantStatusPill,
  ParticipantRefList,
} from '../../components/events/ApplicantDetailPanel';
import ScreenHeader from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import OfflinePaymentDialog from '../../components/payments/OfflinePaymentDialog';
import ToneBadge from '../../components/payments/ToneBadge';
import { useApplicantOrders } from '../../components/payments/useApplicantOrders';
import { useOpenPaymentOrder } from '../../components/payments/useOpenPaymentOrder';

const TAG = 'ApplicantsScreen';

interface Props {
  navigation: NativeStackNavigationProp<AppStackParamList, 'Applicants'>;
  /** Set when opened from a notification */
  notificationTourId?: string;
}

interface ScreenData {
  applicants: Applicant[];
  events: EventDefinition[];
  contexts: ApplicantEventContext[];
  nextRiderId: string | null | undefined;
}

const EMPTY: ScreenData = { applicants: [], events: [], contexts: [], nextRiderId: undefined };

/** Preview only, so a failure just hides it. */
async function loadNextRiderId(tourId: string, isAdministrator: boolean): Promise<string | null | undefined> {
  try {
    const [tour, rows] = await Promise.all([getTourById(tourId), getTourIdSequenceRows(tourId, isAdministrator)]);
    if (!tour) return undefined;
    const format = resolveIdFormats(tour.idSequenceConfig, rows.tourRow?.config, rows.defaultRow?.config).RIDER;
    return nextIdPreview(format, tour.riderSeq ?? 0);
  } catch (error) {
    logger.warn(TAG, 'Next Rider ID preview unavailable', error);
    return undefined;
  }
}

export default function ApplicantsScreen({ navigation, notificationTourId }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const { user } = useAuth();
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const tourId = tour?.tourId;
  const isAdministrator = user?.userRole === UserRole.ADMINISTRATOR;
  const canManage = user ? hasPermission(user.userRole, Permission.MANAGE_APPLICANTS) : false;
  const canWrite = allowsApplicantWrites(tour);

  const [data, setData] = useState<ScreenData>(EMPTY);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{ kind: EventMessageKind; message: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<ApplicantStatus | null>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [request, setRequest] = useState<{ action: ApplicantAction; targets: Applicant[] } | null>(null);
  const requestId = useRef(0);
  const [payment, setPayment] = useState<ApplicantPayable | null>(null);
  const { access: payments } = usePaymentsConfig();
  // Applicant payments are recorded only while the tour is open, like other records.
  const canRecordPayment = payments.manage && canWrite && !isOffline;

  const load = useCallback(async () => {
    if (!tourId || isOffline) {
      setIsLoading(false);
      return;
    }
    const current = requestId.current + 1;
    requestId.current = current;
    setIsLoading(true);
    setBanner(null);
    try {
      const [eventsOutcome, applicantsOutcome, nextRiderId] = await Promise.all([
        listEvents(tourId),
        listAllApplicants(tourId),
        loadNextRiderId(tourId, isAdministrator),
      ]);
      const failure = applicantsOutcome.kind === 'error' ? applicantsOutcome.error
        : eventsOutcome.kind === 'error' ? eventsOutcome.error : null;
      const events = eventsOutcome.kind === 'success' ? eventsOutcome.data.filter(isApplicantEvent) : [];
      const today = getUtcToday();
      const contexts: ApplicantEventContext[] = [];
      await Promise.all(events.map(async (event) => {
        const outcome = await listOccurrences(tourId, event.eventId, { status: OccurrenceStatus.ACTIVE });
        const occurrence = outcome.kind === 'success' ? pickActiveOccurrence(outcome.data, today) : null;
        if (occurrence) contexts.push({ event, occurrence });
      }));
      if (current !== requestId.current) return;
      contexts.sort((a, b) => a.event.eventName.localeCompare(b.event.eventName));
      setData({
        applicants: applicantsOutcome.kind === 'success' ? applicantsOutcome.data.items : [],
        events,
        contexts,
        nextRiderId,
      });
      if (failure) setBanner({ kind: failure.kind, message: failure.message });
    } catch (error) {
      logger.error(TAG, 'Loading applicants failed', error);
      if (current === requestId.current) {
        setBanner({ kind: 'error', message: describeUnexpectedEventError(error) });
      }
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [isAdministrator, isOffline, tourId]);

  // Pre-registration IDs repeat across tours, so nothing carries over.
  useEffect(() => {
    setData(EMPTY);
    setSelected(new Set());
    setDetailId(null);
    setRequest(null);
    setPayment(null);
  }, [tourId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const { applicants, events, contexts, nextRiderId } = data;
  const actions = useMemo(
    () => buildApplicantActions(contexts, getUtcToday(), canManage && canWrite && !isOffline),
    [contexts, canManage, canWrite, isOffline],
  );
  const rows = useMemo(
    () => filterApplicants(applicants, statusFilter, search),
    [applicants, statusFilter, search],
  );
  const names = useMemo(
    () => new Map(applicants.map((item) => [item.preRegistrationId, item.name ?? ''])),
    [applicants],
  );
  const counts = useMemo(() => {
    const result: Partial<Record<ApplicantStatus, number>> = {};
    applicants.forEach((item) => {
      result[item.status] = (result[item.status] ?? 0) + 1;
    });
    return result;
  }, [applicants]);

  // Bulk actions only touch selected applicants that are visible.
  const selectedRows = rows.filter((item) => selected.has(item.preRegistrationId));
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;
  const detail = detailId ? applicants.find((item) => item.preRegistrationId === detailId) ?? null : null;

  const { orders, failed: ordersFailed } = useApplicantOrders(tourId, events, payments.view && !isOffline);
  const openOrder = useOpenPaymentOrder();
  const priceNames = useMemo(() => activityNames(events), [events]);
  const paymentLines = useMemo(
    () => new Map(payments.view ? applicants.map((item) => [
      item.preRegistrationId,
      applicantPaymentLines(
        orders ? orders.get(item.preRegistrationId) ?? [] : null,
        applicantPayables(contexts, item),
        priceNames,
      ),
    ]) : []),
    [payments.view, applicants, orders, contexts, priceNames],
  );
  const showPayments = [...paymentLines.values()].some((lines) => lines.length > 0);
  // The panel closes first, or it would stay over the order.
  const viewOrder = openOrder ? (orderId: string) => {
    setDetailId(null);
    openOrder(orderId);
  } : undefined;

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const openPersonalCodes = user && hasPermission(user.userRole, Permission.MANAGE_PERSONAL_CODES)
    ? () => {
      setRequest(null);
      setDetailId(null);
      navigation.navigate('PersonalCodes', { tourOnly: true });
    }
    : undefined;

  const renderCheckbox = (checked: boolean, label: string, onPress: () => void) => (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      hitSlop={8}
      onPress={onPress}
      style={styles.checkbox}
    >
      <MaterialIcons
        name={checked ? 'check-box' : 'check-box-outline-blank'}
        size={22}
        color={checked ? COLORS.primary : COLORS.textSecondary}
      />
    </TouchableOpacity>
  );

  const codeWarning = (item: Applicant) => (item.missingPersonalCode
    ? <MaterialIcons accessibilityLabel="No personal code" name="warning-amber" size={18} color={COLORS.warning} />
    : null);

  /** Status badges of the fee and add-ons; a badge with an order opens it. */
  const paymentBadges = (item: Applicant) => (paymentLines.get(item.preRegistrationId) ?? []).map((line) => {
    const status = paymentLineStatus(line, orders !== null);
    if (!status) return null;
    const { order } = line;
    const badge = <ToneBadge label={`${line.name}: ${status.label}`} tone={status.tone} />;
    return order && viewOrder ? (
      <TouchableOpacity
        accessibilityLabel={`${paymentLineDescription(line, status.label)}. View order`}
        accessibilityRole="link"
        hitSlop={6}
        key={line.key}
        onPress={() => viewOrder(order.orderId)}
      >
        {badge}
      </TouchableOpacity>
    ) : <View key={line.key}>{badge}</View>;
  });

  const renderRow = ({ item }: { item: Applicant }) => {
    const inputs = describeInputs(item, events).map((line) => line.value).join('; ');
    const checkbox = renderCheckbox(
      selected.has(item.preRegistrationId),
      `Select ${item.preRegistrationId}`,
      () => toggleSelected(item.preRegistrationId),
    );
    return (
      <View style={styles.row}>
        {actions.length > 0 ? checkbox : null}
        <TouchableOpacity
          accessibilityLabel={`Open applicant ${item.preRegistrationId}`}
          accessibilityRole="button"
          onPress={() => setDetailId(item.preRegistrationId)}
          style={isDesktop ? styles.rowBody : styles.cardBody}
        >
          {isDesktop ? (
            <>
              <Text style={[styles.cell, styles.colId, styles.bold]}>{item.preRegistrationId}</Text>
              <Text numberOfLines={1} style={[styles.cell, styles.colName]}>{item.name ?? 'Unknown'}</Text>
              <View style={styles.colStatus}><ApplicantStatusPill status={item.status} /></View>
              <Text style={[styles.cell, styles.colDate]}>{item.appliedAt?.slice(0, 10)}</Text>
              <Text style={[styles.cell, styles.colDate]}>{item.statusUpdatedAt?.slice(0, 10) ?? '—'}</Text>
              <View style={styles.colWide}><ParticipantRefList applicant={item} names={names} /></View>
              <Text numberOfLines={2} style={[styles.cell, styles.colWide]}>{inputs || '—'}</Text>
              {showPayments ? <View style={[styles.colWide, styles.badges]}>{paymentBadges(item)}</View> : null}
              <Text style={[styles.cell, styles.colId]}>{item.riderId ?? '—'}</Text>
              <View style={styles.colWarning}>{codeWarning(item)}</View>
            </>
          ) : (
            <>
              <View style={styles.cardHeader}>
                <Text style={[styles.cell, styles.bold, styles.flex]}>
                  {item.preRegistrationId} · {item.name ?? 'Unknown'}
                </Text>
                {codeWarning(item)}
              </View>
              <View style={styles.cardHeader}>
                <ApplicantStatusPill status={item.status} />
                {item.riderId ? <Text style={styles.cell}>{item.riderId}</Text> : null}
              </View>
              {showPayments ? <View style={styles.badges}>{paymentBadges(item)}</View> : null}
            </>
          )}
        </TouchableOpacity>
      </View>
    );
  };

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Applicants require a connection." /> : null}
      {banner ? (
        <StatusBanner kind={banner.kind} message={banner.message} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
      ) : null}
      {notificationTourId && notificationTourId !== tourId ? (
        <StatusBanner
          kind="warning"
          message={`The notification was about tour ${notificationTourId}. Change the tour to see its applicants.`}
        />
      ) : null}
      {tour && !canWrite ? (
        <StatusBanner
          kind="info"
          message="Applications can be changed only while the tour is open. An Administrator sets this in Define/Update Tour."
        />
      ) : null}
      {!isLoading && !isOffline && !banner && canWrite && contexts.length === 0 ? (
        <StatusBanner
          kind="info"
          message={events.length === 0
            ? 'No registration event is set up for this tour.'
            : 'Start the registration occurrence to record decisions.'}
        />
      ) : null}

      <View style={styles.chips}>
        {[null, ...APPLICANT_STATUSES].map((status) => {
          const active = statusFilter === status;
          const label = status ? APPLICANT_STATUS_LABELS[status] : 'All';
          const count = status ? counts[status] ?? 0 : applicants.length;
          return (
            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              key={status ?? 'all'}
              onPress={() => setStatusFilter(status)}
              style={[styles.chip, active && styles.chipSelected]}
            >
              <Text style={[styles.chipText, active && styles.chipTextSelected]}>{label} ({count})</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <TextInput
        accessibilityLabel="Search applicants"
        onChangeText={setSearch}
        placeholder="Search name, P-ID or Rider ID"
        placeholderTextColor={COLORS.textDisabled}
        style={styles.search}
        value={search}
      />

      {selectedRows.length > 0 && actions.length > 0 ? (
        <View style={styles.bulkBar}>
          <Text style={styles.bold}>{selectedRows.length} selected</Text>
          {actions.map((action) => {
            const targets = targetsFor(action, selectedRows);
            if (targets.length === 0) return null;
            return (
              <TouchableOpacity
                accessibilityRole="button"
                key={action.key}
                onPress={() => setRequest({ action, targets })}
                style={styles.bulkButton}
              >
                <Text style={styles.bulkText}>{action.label} ({targets.length})</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {rows.length > 0 && actions.length > 0 ? (
        <View style={styles.row}>
          {renderCheckbox(allSelected, 'Select all shown', () => {
            setSelected(allSelected ? new Set() : new Set(rows.map((item) => item.preRegistrationId)));
          })}
          {isDesktop ? (
            <View style={styles.rowBody}>
              <Text style={[styles.headerCell, styles.colId]}>P-ID</Text>
              <Text style={[styles.headerCell, styles.colName]}>Name</Text>
              <Text style={[styles.headerCell, styles.colStatus]}>Status</Text>
              <Text style={[styles.headerCell, styles.colDate]}>Applied</Text>
              <Text style={[styles.headerCell, styles.colDate]}>Last change</Text>
              <Text style={[styles.headerCell, styles.colWide]}>Roommate</Text>
              <Text style={[styles.headerCell, styles.colWide]}>Add-ons</Text>
              {showPayments ? <Text style={[styles.headerCell, styles.colWide]}>Payments</Text> : null}
              <Text style={[styles.headerCell, styles.colId]}>Rider ID</Text>
              <View style={styles.colWarning} />
            </View>
          ) : <Text style={styles.headerCell}>Select all shown</Text>}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Applicants"
        showTourChip
        onBack={() => navigation.goBack()}
        right={(
          <TouchableOpacity
            accessibilityLabel="Refresh applicants"
            accessibilityRole="button"
            disabled={isLoading || isOffline}
            onPress={() => void load()}
            style={styles.headerButton}
          >
            <MaterialIcons name="refresh" size={24} color={COLORS.white} />
          </TouchableOpacity>
        )}
      />
      <FlatList
        contentContainerStyle={styles.content}
        data={rows}
        keyExtractor={(item) => item.preRegistrationId}
        ListEmptyComponent={isLoading
          ? <ActivityIndicator color={COLORS.primary} />
          : <Text style={styles.empty}>{applicants.length === 0 ? 'No applicants yet.' : 'No applicants match.'}</Text>}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
        renderItem={renderRow}
      />

      {tourId && detail && !request ? (
        <ApplicantDetailPanel
          tourId={tourId}
          applicant={detail}
          names={names}
          inputs={describeInputs(detail, events)}
          actions={actions.filter((action) => canApply(action, detail))}
          isDesktop={isDesktop}
          onAction={(action) => setRequest({ action, targets: [detail] })}
          onClose={() => setDetailId(null)}
          payments={paymentLines.get(detail.preRegistrationId)}
          paymentStatusKnown={orders !== null}
          paymentStatusFailed={ordersFailed}
          onRecordPayment={canRecordPayment ? setPayment : undefined}
          onViewOrder={viewOrder}
        >
          {payment ? (
            <OfflinePaymentDialog
              tourId={tourId}
              target={{
                title: payment.name,
                participantId: detail.preRegistrationId,
                participantName: detail.name,
                amountPaise: payment.amountPaise,
                subject: {
                  eventId: payment.eventId,
                  occurrenceId: payment.occurrenceId,
                  activityId: payment.activityId,
                  participantType: 'APPLICANT',
                  participantId: detail.preRegistrationId,
                },
              }}
              onChanged={() => void load()}
              onClose={() => setPayment(null)}
            />
          ) : null}
        </ApplicantDetailPanel>
      ) : null}

      {tourId && request ? (
        <ApplicantActionDialog
          tourId={tourId}
          action={request.action}
          targets={request.targets}
          nextRiderId={nextRiderId}
          onOpenPersonalCodes={openPersonalCodes}
          onFinished={() => {
            setSelected(new Set());
            void load();
          }}
          onClose={() => setRequest(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  headerButton: { padding: 4 },
  content: { alignSelf: 'center', maxWidth: 1200, padding: 16, paddingBottom: 32, width: '100%' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 32,
    paddingHorizontal: 12,
  },
  chipSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { color: COLORS.textPrimary, fontSize: 13 },
  chipTextSelected: { color: COLORS.white, fontWeight: '600' },
  search: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    marginBottom: 10,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  bulkBar: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  bulkButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  bulkText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  row: {
    alignItems: 'center',
    borderBottomColor: COLORS.borderLight,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
  },
  checkbox: { alignItems: 'center', justifyContent: 'center', width: 32 },
  rowBody: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, minWidth: 0, paddingVertical: 8 },
  cardBody: { flex: 1, gap: 4, minWidth: 0, paddingVertical: 10 },
  cardHeader: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  flex: { flex: 1, minWidth: 0 },
  cell: { color: COLORS.textPrimary, fontSize: 13 },
  headerCell: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', paddingVertical: 8 },
  bold: { color: COLORS.textPrimary, fontWeight: '700' },
  colId: { width: 64 },
  colName: { flex: 2, minWidth: 0 },
  colStatus: { width: 110 },
  colDate: { width: 80 },
  colWide: { flex: 1.5, minWidth: 0 },
  colWarning: { alignItems: 'center', width: 24 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
});
