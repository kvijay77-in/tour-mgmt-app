/**
 * Tour selection after sign-in — shown instead of the app while the user must
 * pick the tour context (several active tours and no valid remembered tour).
 * The only other way out is Logout.
 *
 * Rendered by RootNavigator outside the app stack (no navigation).
 * See docs/design/tour-setup.md § Tour context.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { useAuth } from '../../context/AuthContext';
import { useTour } from '../../context/TourContext';
import TourPicker from '../../components/tour/TourPicker';
import { canViewAllTours } from '../../utils/permissions';
import { HEADER_PADDING_BOTTOM, HEADER_TITLE_SIZE, useHeaderTopPadding } from '../../components/common/headerMetrics';

export default function TourSelectionScreen() {
  const headerTop = useHeaderTopPadding();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { activeTours, preference, selectTour } = useTour();

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerTop }]}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>Choose a tour</Text>
          <Text style={styles.headerSubtitle}>
            {activeTours.length > 1
              ? 'Several tours are active. Choose the tour to work with.'
              : 'Choose the tour to work with.'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={() => void logout()}
          accessibilityRole="button"
          accessibilityLabel="Logout"
        >
          <MaterialIcons name="logout" size={18} color={COLORS.white} />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <TourPicker
        activeTours={activeTours}
        currentTour={null}
        preference={preference}
        canViewAllTours={canViewAllTours(user?.userRole)}
        confirmLabel="Continue"
        bottomInset={insets.bottom}
        onConfirm={selectTour}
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
    paddingHorizontal: 16,
    paddingBottom: HEADER_PADDING_BOTTOM,
    backgroundColor: COLORS.primary,
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: HEADER_TITLE_SIZE,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  headerSubtitle: {
    marginTop: 0,
    fontSize: 13,
    color: COLORS.white,
    opacity: 0.85,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 6,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.white,
  },
});
