/**
 * Root Navigator — switches between the Auth stack and the authenticated
 * App stack based on AuthContext state.
 *
 * Replaces the previous AuthGate state-machine in App.tsx. Because the
 * entire Auth/App subtree is swapped (not just a screen within one stack),
 * the Auth stack always remounts fresh at Login on sign-out — matching the
 * previous "reset to login on logout" behaviour.
 *
 * See /memories/repo/spa-to-multiscreen-migration-plan.md (Phase 0).
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../context/AuthContext';
import { TourProvider, useTour } from '../context/TourContext';
import { AppConfigProvider } from '../context/AppConfigContext';
import { NameDirectoryProvider } from '../context/NameDirectoryContext';
import { NotificationProvider } from '../context/NotificationContext';
import { PaymentsConfigProvider } from '../context/PaymentsConfigContext';
import { COLORS } from '../constants/colors';
import AuthNavigator from './AuthNavigator';
import AppNavigator from './AppNavigator';
import TourSelectionScreen from '../screens/tour/TourSelectionScreen';

/**
 * Waits for the first tour resolution, asks for a tour when needed, and
 * remounts the app subtree whenever the tour context changes, so every
 * tour-scoped context, cache and screen starts fresh (at Home).
 *
 * The old subtree is unmounted for one render before the new one mounts.
 * Swapped in a single render, the new navigator would take over the old
 * navigation state and stay on the previous tour's screen.
 */
function TourGate({ children }: { children: React.ReactNode }) {
  const { tour, needsSelection, isLoading } = useTour();
  const hasResolvedRef = useRef(false);
  if (!isLoading) hasResolvedRef.current = true;

  const tourKey = tour?.tourId ?? 'no-tour';
  const [mountedKey, setMountedKey] = useState(tourKey);
  useEffect(() => {
    setMountedKey(tourKey);
  }, [tourKey]);

  if (!hasResolvedRef.current || (!needsSelection && mountedKey !== tourKey)) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }
  if (needsSelection) {
    return <TourSelectionScreen />;
  }
  return <React.Fragment key={tourKey}>{children}</React.Fragment>;
}

export default function RootNavigator() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!user) {
    return <AuthNavigator />;
  }

  return (
    <TourProvider>
      <TourGate>
        <AppConfigProvider>
          <NameDirectoryProvider>
            <NotificationProvider>
              <PaymentsConfigProvider>
                <StatusBar style="auto" />
                <AppNavigator />
              </PaymentsConfigProvider>
            </NotificationProvider>
          </NameDirectoryProvider>
        </AppConfigProvider>
      </TourGate>
    </TourProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
});
