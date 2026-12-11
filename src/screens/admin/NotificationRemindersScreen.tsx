import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { useTour } from '../../context/TourContext';
import { allowsApplicantWrites } from '../../utils/tourSelection';
import { listEvents, listOccurrences } from '../../services/api/eventsApi';
import {
  createNotificationReminder,
  describeUnexpectedNotificationError,
} from '../../services/api/notificationApi';
import { listRides } from '../../services/api/rideApi';
import { EventActivity, EventDefinition, EventOccurrence, OccurrenceStatus, Ride, RideStatus } from '../../types/models';
import { reminderActivities } from '../../utils/applicantActions';
import { isApplicantEvent } from '../../utils/eventEffects';
import { formatOccurrenceLabel } from '../../utils/eventWindows';
import { logger } from '../../utils/logger';
import { HEADER_PADDING_BOTTOM, useHeaderTopPadding } from '../../components/common/headerMetrics';

const TAG = 'NotificationRemindersScreen';

interface NotificationRemindersScreenProps {
  onClose: () => void;
}

const APPLICANT_REMINDERS = [
  { ruleId: 'APPLICANT_ACTIVITY_OPEN', label: 'Window open' },
  { ruleId: 'APPLICANT_ACTIVITY_REMINDER', label: 'Reminder' },
] as const;

function isActiveRide(ride: Ride): boolean {
  return [RideStatus.ACTIVE, RideStatus.OPEN, RideStatus.STARTED].includes(ride.status);
}

export default function NotificationRemindersScreen({ onClose }: NotificationRemindersScreenProps) {
  const headerTop = useHeaderTopPadding();
  const { isOffline } = useOffline();
  const { tour } = useTour();
  const [rides, setRides] = useState<Ride[]>([]);
  const [eventRows, setEventRows] = useState<Array<{ event: EventDefinition; occurrence: EventOccurrence }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState<Record<string, boolean>>({});
  // Shown inline because Alert does nothing on web.
  const [applicantResults, setApplicantResults] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!tour?.tourId || isOffline) return;
    setIsLoading(true);
    try {
      const [ridesData, eventsOutcome] = await Promise.all([
        listRides(tour.tourId, { limit: 200 }),
        listEvents(tour.tourId),
      ]);
      setRides(ridesData.filter(isActiveRide));

      if (eventsOutcome.kind !== 'success') {
        setEventRows([]);
        return;
      }
      const occurrences = await Promise.all(eventsOutcome.data.map((event) =>
        listOccurrences(tour.tourId, event.eventId, { status: OccurrenceStatus.ACTIVE })));
      const rows: Array<{ event: EventDefinition; occurrence: EventOccurrence }> = [];
      occurrences.forEach((outcome, index) => {
        if (outcome.kind !== 'success') return;
        const event = eventsOutcome.data[index];
        outcome.data.forEach((occurrence) => rows.push({ event, occurrence }));
      });
      setEventRows(rows);
    } catch (error) {
      logger.error(TAG, 'Unable to load reminder candidates', error);
      Alert.alert('Unable to load', 'Could not load active rides/events. Please retry.');
    } finally {
      setIsLoading(false);
    }
  }, [isOffline, tour?.tourId]);

  const sendRideReminder = async (ride: Ride) => {
    if (!tour?.tourId) return;
    setIsSending((current) => ({ ...current, [`ride:${ride.rideId}`]: true }));
    try {
      const outcome = await createNotificationReminder({
        reminderType: 'RIDE_CHECKIN_NOT_STARTED',
        tourId: tour.tourId,
        rideId: ride.rideId,
      });
      if (outcome.kind === 'success') {
        Alert.alert(
          'Reminder sent',
          `Notified ${outcome.data.targetCount} rider(s).${outcome.data.riderIds?.length ? `\nRiders: ${outcome.data.riderIds.join(', ')}` : ''}`,
        );
        return;
      }
      if (outcome.kind === 'unavailable') {
        Alert.alert('Notifications unavailable', 'Reminder API is not deployed yet.');
        return;
      }
      Alert.alert('Unable to send', outcome.error.message);
    } catch (error) {
      Alert.alert('Unable to send', describeUnexpectedNotificationError(error));
    } finally {
      setIsSending((current) => {
        const next = { ...current };
        delete next[`ride:${ride.rideId}`];
        return next;
      });
    }
  };

  const sendEventReminder = async (event: EventDefinition, occurrence: EventOccurrence) => {
    if (!tour?.tourId) return;
    const key = `event:${occurrence.occurrenceId}`;
    setIsSending((current) => ({ ...current, [key]: true }));
    try {
      const outcome = await createNotificationReminder({
        reminderType: 'EVENT_CHECKIN_NOT_STARTED',
        tourId: tour.tourId,
        eventId: event.eventId,
        occurrenceId: occurrence.occurrenceId,
      });
      if (outcome.kind === 'success') {
        Alert.alert(
          'Reminder sent',
          `Notified ${outcome.data.targetCount} rider(s).${outcome.data.riderIds?.length ? `\nRiders: ${outcome.data.riderIds.join(', ')}` : ''}`,
        );
        return;
      }
      if (outcome.kind === 'unavailable') {
        Alert.alert('Notifications unavailable', 'Reminder API is not deployed yet.');
        return;
      }
      Alert.alert('Unable to send', outcome.error.message);
    } catch (error) {
      Alert.alert('Unable to send', describeUnexpectedNotificationError(error));
    } finally {
      setIsSending((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  };

  const sendApplicantReminder = async (
    event: EventDefinition,
    occurrence: EventOccurrence,
    activity: EventActivity,
    ruleId: string,
  ) => {
    if (!tour?.tourId) return;
    const rowKey = `applicant:${occurrence.occurrenceId}:${activity.activityId}`;
    setIsSending((current) => ({ ...current, [rowKey]: true }));
    setApplicantResults((current) => ({ ...current, [rowKey]: '' }));
    let message: string;
    try {
      const outcome = await createNotificationReminder({
        reminderType: 'APPLICANT_ACTIVITY',
        tourId: tour.tourId,
        eventId: event.eventId,
        occurrenceId: occurrence.occurrenceId,
        activityId: activity.activityId,
        ruleId,
      });
      if (outcome.kind === 'success') {
        const { targetCount, truncated } = outcome.data;
        message = targetCount === 0
          ? 'No applicants to notify.'
          : `Notified ${targetCount} applicant(s).${truncated ? ' The recipient limit was reached.' : ''}`;
      } else {
        message = outcome.kind === 'unavailable' ? 'Reminder API is not deployed yet.' : outcome.error.message;
      }
    } catch (error) {
      message = describeUnexpectedNotificationError(error);
    }
    setApplicantResults((current) => ({ ...current, [rowKey]: message }));
    setIsSending((current) => {
      const next = { ...current };
      delete next[rowKey];
      return next;
    });
  };

  const riderEventRows = eventRows.filter(({ event }) => !isApplicantEvent(event));
  const applicantEventRows = eventRows.filter(({ event }) => isApplicantEvent(event));

  useEffect(() => {
    if (!isOffline) void load();
  }, [isOffline, load]);

  return (
    <View style={[styles.container, { paddingTop: headerTop }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={onClose} accessibilityLabel="Close reminders screen">
          <MaterialIcons name="close" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Send Reminders</Text>
        <TouchableOpacity style={styles.refreshButton} onPress={() => void load()} disabled={isLoading || isOffline}>
          <Text style={styles.refreshButtonText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
      >
        {isOffline ? <Text style={styles.infoText}>Reminder actions need internet connectivity.</Text> : null}
        {!tour?.tourId ? <Text style={styles.infoText}>No active tour selected.</Text> : null}
        {!isOffline && tour?.tourId && rides.length === 0 && eventRows.length === 0 && !isLoading ? (
          <Text style={styles.infoText}>No active rides or events found.</Text>
        ) : null}

        <Text style={styles.sectionTitle}>Active rides</Text>
        {rides.map((ride) => {
          const key = `ride:${ride.rideId}`;
          const busy = Boolean(isSending[key]);
          return (
            <View key={ride.rideId} style={styles.item}>
              <View style={styles.itemText}>
                <Text style={styles.itemTitle}>{ride.name || ride.rideId}</Text>
                <Text style={styles.itemMeta}>{ride.date} · {ride.status}</Text>
              </View>
              <TouchableOpacity style={[styles.actionButton, busy && styles.disabled]} disabled={busy || isOffline} onPress={() => void sendRideReminder(ride)}>
                <Text style={styles.actionButtonText}>{busy ? 'Sending…' : 'Send reminder'}</Text>
              </TouchableOpacity>
            </View>
          );
        })}

        <Text style={styles.sectionTitle}>Active events</Text>
        {riderEventRows.map(({ event, occurrence }) => {
          const key = `event:${occurrence.occurrenceId}`;
          const busy = Boolean(isSending[key]);
          return (
            <View key={occurrence.occurrenceId} style={styles.item}>
              <View style={styles.itemText}>
                <Text style={styles.itemTitle}>{event.eventName}</Text>
                <Text style={styles.itemMeta}>
                  {occurrence.date} #{occurrence.seq} · {occurrence.status}
                </Text>
              </View>
              <TouchableOpacity style={[styles.actionButton, busy && styles.disabled]} disabled={busy || isOffline} onPress={() => void sendEventReminder(event, occurrence)}>
                <Text style={styles.actionButtonText}>{busy ? 'Sending…' : 'Send reminder'}</Text>
              </TouchableOpacity>
            </View>
          );
        })}

        {applicantEventRows.length > 0 ? <Text style={styles.sectionTitle}>Applicant activity</Text> : null}
        {applicantEventRows.length > 0 && !allowsApplicantWrites(tour) ? (
          <Text style={styles.infoText}>Applicant reminders can be sent only while the tour is open.</Text>
        ) : null}
        {(allowsApplicantWrites(tour) ? applicantEventRows : []).map(({ event, occurrence }) => (
          <View key={occurrence.occurrenceId} style={styles.item}>
            <View style={styles.itemText}>
              <Text style={styles.itemTitle}>{event.eventName}</Text>
              <Text style={styles.itemMeta}>{formatOccurrenceLabel(occurrence)} · {occurrence.status}</Text>
            </View>
            {reminderActivities(event, occurrence).map((activity) => {
              const rowKey = `applicant:${occurrence.occurrenceId}:${activity.activityId}`;
              const busy = Boolean(isSending[rowKey]);
              return (
                <View key={activity.activityId} style={styles.activityRow}>
                  <Text style={styles.activityName}>{activity.name}</Text>
                  <View style={styles.activityActions}>
                    {APPLICANT_REMINDERS.map(({ ruleId, label }) => (
                      <TouchableOpacity
                        accessibilityLabel={`${label}: ${activity.name}`}
                        accessibilityRole="button"
                        disabled={busy || isOffline}
                        key={ruleId}
                        onPress={() => void sendApplicantReminder(event, occurrence, activity, ruleId)}
                        style={[styles.actionButton, (busy || isOffline) && styles.disabled]}
                      >
                        <Text style={styles.actionButtonText}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {applicantResults[rowKey] ? <Text style={styles.itemMeta}>{applicantResults[rowKey]}</Text> : null}
                </View>
              );
            })}
          </View>
        ))}

        {isLoading ? <ActivityIndicator color={COLORS.primary} style={styles.loader} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 12,
    paddingBottom: HEADER_PADDING_BOTTOM,
  },
  iconButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, marginLeft: 6, color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
  refreshButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  refreshButtonText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  content: { padding: 16, gap: 8 },
  sectionTitle: { marginTop: 8, color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  infoText: { color: COLORS.textSecondary, fontSize: 13 },
  item: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  itemText: { gap: 2 },
  activityRow: { borderTopColor: COLORS.border, borderTopWidth: 1, gap: 6, paddingTop: 8 },
  activityName: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  activityActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  itemTitle: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  itemMeta: { color: COLORS.textSecondary, fontSize: 12 },
  actionButton: {
    alignSelf: 'flex-start',
    borderColor: COLORS.primary,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  actionButtonText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  loader: { marginVertical: 24 },
  disabled: { opacity: 0.6 },
});
