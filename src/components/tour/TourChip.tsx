/**
 * TourChip — shows the current tour context in headers (Home, Dashboard,
 * SideNav), with a "Read-only" marker for non-active tours. When the user can
 * switch tours, tapping it opens "Change tour".
 */

import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { CommonActions } from '@react-navigation/native';
import { COLORS } from '../../constants/colors';
import { useTour } from '../../context/TourContext';
import { navigationRef } from '../../navigation/navigationRef';

/** Open the "Change tour" screen (works from inside and outside the app stack). */
export function openChangeTour(): void {
  if (navigationRef.isReady()) {
    navigationRef.dispatch(CommonActions.navigate('ChangeTour'));
  }
}

export interface TourChipProps {
  /** White-on-primary styling for coloured headers */
  light?: boolean;
  style?: StyleProp<ViewStyle>;
}

export default function TourChip({ light = false, style }: TourChipProps) {
  const { tour, isReadOnly, canChangeTour } = useTour();
  if (!tour) return null;

  const textColor = light ? COLORS.white : COLORS.primary;
  const label = isReadOnly
    ? `${tour.name} · Read-only (${tour.status.toLowerCase()})`
    : tour.name;

  const content = (
    <>
      <MaterialIcons name={isReadOnly ? 'lock-outline' : 'flag'} size={14} color={textColor} />
      <Text style={[styles.text, { color: textColor }]} numberOfLines={1}>{label}</Text>
      {canChangeTour && <MaterialIcons name="swap-horiz" size={16} color={textColor} />}
    </>
  );

  const chipStyle = [
    styles.chip,
    light ? styles.chipLight : styles.chipDark,
    isReadOnly && styles.chipReadOnly,
    style,
  ];

  if (!canChangeTour) {
    return <View style={chipStyle} accessibilityLabel={`Tour: ${label}`}>{content}</View>;
  }
  return (
    <TouchableOpacity
      style={chipStyle}
      onPress={openChangeTour}
      accessibilityRole="button"
      accessibilityLabel={`Tour: ${label}. Change tour`}
    >
      {content}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  chipLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  chipDark: {
    backgroundColor: COLORS.primary + '12',
    borderColor: COLORS.primary + '40',
  },
  chipReadOnly: {
    borderColor: COLORS.warning,
  },
  text: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
  },
});
