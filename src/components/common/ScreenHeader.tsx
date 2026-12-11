/**
 * ScreenHeader — the one page header used by every screen (except Home,
 * which carries the org name, notification bell and account menu).
 *
 * Navigation convention (docs/design/architecture.md § Screen layout):
 * - `home`: a module opened from Home or the sidebar returns to Home.
 * - `arrow-back`: a drill-down screen returns to the screen it came from.
 * - `close`: a short task shown as a full-screen modal is cancelled/closed.
 */

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import TourChip from '../tour/TourChip';
import { HEADER_PADDING_BOTTOM, HEADER_TITLE_SIZE, useHeaderTopPadding } from './headerMetrics';

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

export type ScreenHeaderBackIcon = 'arrow-back' | 'home' | 'close';

const BACK_LABELS: Record<ScreenHeaderBackIcon, string> = {
  'arrow-back': 'Go back',
  home: 'Go to Home',
  close: 'Close',
};

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Show the tour chip (tap to change tour, read-only marker) instead of the subtitle. */
  showTourChip?: boolean;
  onBack?: () => void;
  backIcon?: ScreenHeaderBackIcon;
  right?: React.ReactNode;
}

export default function ScreenHeader({
  title,
  subtitle,
  showTourChip = false,
  onBack,
  backIcon = 'arrow-back',
  right,
}: ScreenHeaderProps) {
  const headerTop = useHeaderTopPadding();

  return (
    <View style={[styles.header, { paddingTop: headerTop }]}>
      {onBack ? (
        <TouchableOpacity
          accessibilityLabel={BACK_LABELS[backIcon]}
          accessibilityRole="button"
          hitSlop={8}
          onPress={onBack}
          style={styles.backButton}
        >
          <MaterialIcons name={backIcon} size={24} color={COLORS.white} />
        </TouchableOpacity>
      ) : null}
      <View style={styles.titleWrap}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {showTourChip ? <TourChip light style={styles.tourChip} /> : null}
        {!showTourChip && subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

interface HeaderIconButtonProps {
  icon: MaterialIconName;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
}

/** White icon action for the right side of a ScreenHeader. */
export function HeaderIconButton({ icon, accessibilityLabel, onPress, disabled }: HeaderIconButtonProps) {
  return (
    <TouchableOpacity
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={[styles.actionButton, disabled && styles.disabled]}
    >
      <MaterialIcons name={icon} size={24} color={COLORS.white} />
    </TouchableOpacity>
  );
}

interface HeaderTextButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}

/** Outlined white text action (e.g. "Send") for the right side of a ScreenHeader. */
export function HeaderTextButton({ label, onPress, disabled, busy }: HeaderTextButtonProps) {
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[styles.textButton, (disabled || busy) && styles.disabled]}
    >
      {busy ? <ActivityIndicator color={COLORS.white} size="small" /> : <Text style={styles.textButtonText}>{label}</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    gap: 8,
    paddingBottom: HEADER_PADDING_BOTTOM,
    paddingHorizontal: 16,
  },
  backButton: { padding: 4 },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { color: COLORS.white, fontSize: HEADER_TITLE_SIZE, fontWeight: '700' },
  tourChip: { marginTop: 2 },
  subtitle: { color: COLORS.white, fontSize: 13, marginTop: 0, opacity: 0.85 },
  actionButton: { padding: 4 },
  textButton: {
    alignItems: 'center',
    borderColor: COLORS.white,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 32,
    minWidth: 64,
    paddingHorizontal: 12,
  },
  textButtonText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
