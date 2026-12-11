/**
 * Change tour — opened from the account menus and the tour chip. Switching
 * the tour reloads the app for the new tour (RootNavigator remounts the app
 * under the new tourId) and starts again at Home.
 *
 * Unsent items stay queued under the tour they were captured for and are
 * sent when that tour is selected again.
 *
 * See docs/design/tour-setup.md § Tour context.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { useAuth } from '../../context/AuthContext';
import { TourRememberChoice, useTour } from '../../context/TourContext';
import { useSyncStatus } from '../../context/SyncStatusContext';
import TourPicker from '../../components/tour/TourPicker';
import { canViewAllTours } from '../../utils/permissions';
import { Tour } from '../../types/models';
import { HEADER_PADDING_BOTTOM, HEADER_TITLE_SIZE, useHeaderTopPadding } from '../../components/common/headerMetrics';

interface ChangeTourScreenProps {
  onClose: () => void;
}

export default function ChangeTourScreen({ onClose }: ChangeTourScreenProps) {
  const headerTop = useHeaderTopPadding();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { tour, activeTours, preference, selectTour } = useTour();
  const { pendingCount, failedCount } = useSyncStatus();
  const unsentCount = pendingCount + failedCount;

  const handleConfirm = async (next: Tour, remember: TourRememberChoice) => {
    await selectTour(next, remember);
    // Always close once the tour context is set. If the switch remounts the
    // app, this screen is already gone and goBack is a harmless no-op.
    onClose();
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerTop }]}>
        <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close">
          <MaterialIcons name="close" size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Change tour</Text>
      </View>

      {unsentCount > 0 && (
        <View style={styles.notice}>
          <MaterialIcons name="info-outline" size={16} color={COLORS.warning} />
          <Text style={styles.noticeText}>
            {unsentCount} unsent item{unsentCount === 1 ? '' : 's'} stay on this device and are sent
            when their tour is selected again.
          </Text>
        </View>
      )}

      <TourPicker
        activeTours={activeTours}
        currentTour={tour}
        preference={preference}
        canViewAllTours={canViewAllTours(user?.userRole)}
        confirmLabel="Use this tour"
        bottomInset={insets.bottom}
        onConfirm={handleConfirm}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: HEADER_PADDING_BOTTOM,
    backgroundColor: COLORS.primary,
  },
  closeButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: HEADER_TITLE_SIZE,
    fontWeight: '700',
    color: COLORS.white,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: COLORS.warning + '14',
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
