/**
 * Hotels module — room allocation (MANAGE_HOTEL_ALLOCATIONS, responsive,
 * online-only): pick a hotel and night to see room-wise stays (by-hotel GET,
 * server-sorted), enter the manual adjustment screen, or run the "Upload
 * allocations" CSV action. Hotels themselves are defined on the Hotel
 * definitions screen (Tour setup).
 *
 * See docs/Event-Engine-Design.md § HotelManagementScreen.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS } from '../../constants/colors';
import { EventMessageKind, HOTEL_MESSAGES } from '../../constants/eventMessages';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { useOffline } from '../../context/OfflineContext';
import { useTour } from '../../context/TourContext';
import { goHomeAction, useVisibleModules } from '../../navigation/modules';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { listHotels, listStaysByHotel } from '../../services/api/hotelsApi';
import { Hotel, RoomAllocation, TourStatus } from '../../types/models';
import { AppStackParamList } from '../../types/navigation';
import { isValidDateString, toLocalDateString } from '../../utils/eventActivity';
import { logger } from '../../utils/logger';
import { isTourFeatureAvailable } from '../../utils/tourSelection';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';

const TAG = 'HotelManagementScreen';
const TOAST_DURATION_MS = 4000;

interface HotelManagementScreenProps {
  navigation: NativeStackNavigationProp<AppStackParamList, 'HotelManagement'>;
}

type Banner = { kind: EventMessageKind; message: string };

interface RoomGroup {
  roomNo: string;
  roomCapacity: number;
  stays: RoomAllocation[];
}

function sortHotels(hotels: Hotel[]): Hotel[] {
  return [...hotels].sort((a, b) => a.name.localeCompare(b.name) || a.hotelId.localeCompare(b.hotelId));
}

/** Keeps the server order (roomNo, riderId). */
function groupByRoom(stays: RoomAllocation[]): RoomGroup[] {
  const groups: RoomGroup[] = [];
  const byRoom = new Map<string, RoomGroup>();
  for (const stay of stays) {
    const key = stay.roomNo ?? '';
    let group = byRoom.get(key);
    if (!group) {
      group = { roomNo: key, roomCapacity: stay.roomCapacity ?? 2, stays: [] };
      byRoom.set(key, group);
      groups.push(group);
    }
    group.stays.push(stay);
  }
  return groups;
}

export default function HotelManagementScreen({ navigation }: HotelManagementScreenProps) {
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const { hasHome } = useVisibleModules();
  const { riderNamesById, getRiderDisplayName } = useNameDirectory();
  const tourId = tour?.tourId;

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedHotelId, setSelectedHotelId] = useState<string | null>(null);
  const [stayDate, setStayDate] = useState(toLocalDateString());
  const [stays, setStays] = useState<RoomAllocation[] | null>(null);
  const [staysLoading, setStaysLoading] = useState(false);
  const [staysError, setStaysError] = useState<string | null>(null);
  const staysRequest = useRef(0);

  const [riderInput, setRiderInput] = useState('');
  const [riderInputError, setRiderInputError] = useState<string | null>(null);

  const actionsDisabled = isOffline;
  const allocationDisabled = actionsDisabled || !isTourFeatureAvailable(tour, 'hotelAllocation');
  // A completed tour keeps the night picker, to look back at its rooms.
  const nightDisabled = actionsDisabled || (allocationDisabled && tour?.status !== TourStatus.COMPLETED);
  const selectedHotel = hotels.find((hotel) => hotel.hotelId === selectedHotelId) ?? null;
  const validStayDate = isValidDateString(stayDate);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadHotels = useCallback(async () => {
    if (!tourId || isOffline) {
      setIsLoading(false);
      return;
    }
    setBanner(null);
    try {
      const outcome = await listHotels(tourId);
      if (outcome.kind === 'error') {
        setBanner({ kind: outcome.error.kind, message: outcome.error.message });
        return;
      }
      const sorted = sortHotels(outcome.data);
      setHotels(sorted);
      setSelectedHotelId((current) => (current && sorted.some((hotel) => hotel.hotelId === current)
        ? current
        : sorted[0]?.hotelId ?? null));
    } catch (err) {
      logger.error(TAG, 'Loading hotels failed', err);
      setBanner({ kind: 'error', message: describeUnexpectedEventError(err) });
    } finally {
      setIsLoading(false);
    }
  }, [isOffline, tourId]);

  const loadStays = useCallback(async () => {
    const current = staysRequest.current + 1;
    staysRequest.current = current;
    if (!tourId || !selectedHotelId || !validStayDate || isOffline) {
      setStays(null);
      setStaysError(null);
      return;
    }
    setStaysLoading(true);
    setStaysError(null);
    try {
      const outcome = await listStaysByHotel(tourId, selectedHotelId, stayDate);
      if (current !== staysRequest.current) return;
      if (outcome.kind === 'error') {
        setStays(null);
        setStaysError(outcome.error.message);
        if (outcome.error.code === 'HOTEL_NOT_FOUND') void loadHotels();
        return;
      }
      setStays(outcome.data);
    } catch (err) {
      logger.error(TAG, 'Loading stays failed', err);
      if (current === staysRequest.current) {
        setStays(null);
        setStaysError(describeUnexpectedEventError(err));
      }
    } finally {
      if (current === staysRequest.current) setStaysLoading(false);
    }
  }, [isOffline, loadHotels, selectedHotelId, stayDate, tourId, validStayDate]);

  useFocusEffect(
    useCallback(() => {
      void loadHotels();
    }, [loadHotels]),
  );

  useFocusEffect(
    useCallback(() => {
      void loadStays();
    }, [loadStays]),
  );

  const goHome = () => navigation.dispatch(goHomeAction());

  // ---- Allocate a rider --------------------------------------------------

  const openAdjust = (riderId: string) => {
    navigation.navigate('HotelAllocationAdjust', { riderId, stayDate });
  };

  const allocateRider = () => {
    const riderId = riderInput.trim().toUpperCase();
    if (!riderId) return;
    const hasDirectory = Object.keys(riderNamesById).length > 0;
    if (hasDirectory && !(riderId in riderNamesById)) {
      setRiderInputError(HOTEL_MESSAGES.RIDER_NOT_IN_TOUR.replace('{riderId}', riderId));
      return;
    }
    setRiderInputError(null);
    setRiderInput('');
    openAdjust(riderId);
  };

  // ---- Rendering ---------------------------------------------------------

  const renderHotelPicker = () => (
    <View style={styles.pickerWrap}>
      <Text style={styles.label}>Hotel</Text>
      <View style={styles.chipRow}>
        {hotels.map((hotel) => {
          const selected = hotel.hotelId === selectedHotelId;
          return (
            <TouchableOpacity
              accessibilityLabel={`Show rooms at ${hotel.name}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={hotel.hotelId}
              onPress={() => setSelectedHotelId(hotel.hotelId)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>
                {hotel.name} · {hotel.city}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const renderRooms = () => {
    const groups = stays ? groupByRoom(stays) : [];
    return (
      <View style={styles.column}>
        <Text style={styles.sectionTitle}>Rooms {selectedHotel ? `· ${selectedHotel.name}` : ''}</Text>
        <View style={styles.formRow}>
          <View style={styles.formCell}>
            <Text style={styles.label}>Night (YYYY-MM-DD)</Text>
            <TextInput
              accessibilityLabel="Stay date"
              editable={!nightDisabled}
              onChangeText={setStayDate}
              placeholder="2026-02-12"
              placeholderTextColor={COLORS.textDisabled}
              style={[styles.input, !validStayDate && styles.inputError, nightDisabled && styles.disabled]}
              value={stayDate}
            />
            {!validStayDate ? <Text style={styles.errorText}>Enter a valid date as YYYY-MM-DD.</Text> : null}
          </View>
          <View style={styles.formCell}>
            <Text style={styles.label}>Allocate a rider for this night</Text>
            <View style={styles.inlineRow}>
              <TextInput
                accessibilityLabel="Rider ID to allocate"
                autoCapitalize="characters"
                editable={!allocationDisabled}
                onChangeText={(value) => {
                  setRiderInput(value);
                  setRiderInputError(null);
                }}
                onSubmitEditing={allocateRider}
                placeholder="R57"
                placeholderTextColor={COLORS.textDisabled}
                style={[styles.input, styles.flexInput, riderInputError ? styles.inputError : null, allocationDisabled && styles.disabled]}
                value={riderInput}
              />
              <TouchableOpacity
                accessibilityRole="button"
                disabled={allocationDisabled || !validStayDate || !riderInput.trim()}
                onPress={allocateRider}
                style={[styles.smallButton, (allocationDisabled || !validStayDate || !riderInput.trim()) && styles.disabled]}
              >
                <Text style={styles.smallButtonText}>Allocate…</Text>
              </TouchableOpacity>
            </View>
            {riderInputError ? <Text style={styles.errorText}>{riderInputError}</Text> : null}
          </View>
        </View>

        {staysError ? <StatusBanner kind="error" message={staysError} primaryAction={{ label: 'Retry', onPress: () => void loadStays() }} /> : null}
        {staysLoading ? <ActivityIndicator color={COLORS.primary} style={styles.loader} /> : null}
        {!selectedHotel && hotels.length > 0 ? <Text style={styles.empty}>Select a hotel to see its rooms.</Text> : null}
        {stays && groups.length === 0 && !staysLoading ? <Text style={styles.empty}>{HOTEL_MESSAGES.NO_STAYS}</Text> : null}
        {groups.map((group) => (
          <View key={group.roomNo} style={styles.roomCard}>
            <View style={styles.roomHeader}>
              <MaterialIcons name="meeting-room" size={18} color={COLORS.textSecondary} />
              <Text style={styles.roomTitle}>Room {group.roomNo}</Text>
              <Text style={styles.metaText}>{group.stays.length}/{group.roomCapacity}</Text>
            </View>
            {group.stays.map((stay) => (
              <TouchableOpacity
                accessibilityLabel={`Adjust allocation for ${getRiderDisplayName(stay.riderId).name} ${stay.riderId}`}
                accessibilityRole="button"
                disabled={allocationDisabled}
                key={stay.riderId}
                onPress={() => openAdjust(stay.riderId)}
                style={styles.stayRow}
              >
                <View style={styles.stayInfo}>
                  <Text style={styles.stayName}>{getRiderDisplayName(stay.riderId).name} · {stay.riderId}</Text>
                  {stay.sharingWith?.length ? (
                    <Text style={styles.metaText}>Sharing with {stay.sharingWith.join(', ')}</Text>
                  ) : null}
                </View>
                {stay.source ? <Text style={styles.sourceBadge}>{stay.source === 'UPLOAD' ? 'Upload' : 'Manual'}</Text> : null}
                <MaterialIcons name="chevron-right" size={22} color={allocationDisabled ? COLORS.textDisabled : COLORS.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Hotels"
        showTourChip
        onBack={hasHome ? goHome : undefined}
        backIcon="home"
        right={(
          <HeaderIconButton
            icon="refresh"
            accessibilityLabel="Refresh"
            disabled={actionsDisabled}
            onPress={() => {
              void loadHotels();
              void loadStays();
            }}
          />
        )}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!tourId ? <StatusBanner kind="info" message="No active tour is selected." /> : null}
        {isOffline ? <StatusBanner kind="warning" message={HOTEL_MESSAGES.OFFLINE} /> : null}
        {toast ? <StatusBanner kind="info" message={toast} onDismiss={() => setToast(null)} /> : null}
        {banner ? (
          <StatusBanner
            kind={banner.kind}
            message={banner.message}
            onDismiss={() => setBanner(null)}
            primaryAction={{ label: 'Retry', onPress: () => void loadHotels() }}
          />
        ) : null}

        {tour && !isTourFeatureAvailable(tour, 'hotelAllocation') ? (
          <StatusBanner kind="info" message="Room allocation and allocation upload are available only while the tour is active." />
        ) : null}

        <View style={styles.toolbar}>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={allocationDisabled || !tourId}
            onPress={() => navigation.navigate('HotelAllocationUpload')}
            style={[styles.toolbarButton, (allocationDisabled || !tourId) && styles.disabled]}
          >
            <MaterialIcons name="upload-file" size={18} color={COLORS.primary} />
            <Text style={styles.toolbarButtonText}>Upload allocations</Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <ActivityIndicator color={COLORS.primary} style={styles.loader} />
        ) : (
          <>
            {hotels.length === 0 && !isOffline && tourId ? (
              <Text style={styles.empty}>{HOTEL_MESSAGES.NO_HOTELS_FOR_ALLOCATION}</Text>
            ) : (
              renderHotelPicker()
            )}
            {selectedHotel ? renderRooms() : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 1100, padding: 16, paddingBottom: 32, width: '100%' },
  loader: { marginVertical: 24 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  toolbarButton: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  toolbarButtonText: { color: COLORS.primary, fontSize: 14, fontWeight: '600' },
  column: { flex: 1, gap: 10, minWidth: 0 },
  sectionTitle: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  empty: { color: COLORS.textSecondary, paddingVertical: 16, textAlign: 'center' },
  metaText: { color: COLORS.textSecondary, fontSize: 12 },
  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formCell: { flexBasis: 200, flexGrow: 1 },
  inlineRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  flexInput: { flex: 1 },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  roomCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  roomHeader: { alignItems: 'center', flexDirection: 'row', gap: 8, marginBottom: 4 },
  roomTitle: { color: COLORS.textPrimary, flex: 1, fontSize: 15, fontWeight: '700' },
  stayRow: {
    alignItems: 'center',
    borderTopColor: COLORS.borderLight,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    paddingVertical: 6,
  },
  stayInfo: { flex: 1, minWidth: 0 },
  stayName: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  sourceBadge: {
    backgroundColor: COLORS.gray[200],
    borderRadius: 10,
    color: COLORS.textPrimary,
    fontSize: 11,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  smallButton: {
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 12,
  },
  smallButtonText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  pickerWrap: { marginBottom: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: COLORS.white },
});
