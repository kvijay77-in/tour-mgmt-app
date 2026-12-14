/** A labelled single choice shown as chips; the empty value means "All" when offered. */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../../constants/colors';

interface Props<T extends string> {
  label: string;
  value: T | '';
  options: { value: T; label: string }[];
  onChange: (value: T | '') => void;
  /** Offer "All" (the empty value) before the options */
  includeAll?: boolean;
}

export default function FilterChips<T extends string>({ label, value, options, onChange, includeAll = true }: Props<T>) {
  const choices: { value: T | ''; label: string }[] = includeAll ? [{ value: '', label: 'All' }, ...options] : options;
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.chips}>
        {choices.map((option) => {
          const selected = option.value === value;
          return (
            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              key={option.value || 'all'}
              onPress={() => onChange(option.value)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.text, selected && styles.textSelected]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 8 },
  label: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
  text: { color: COLORS.textPrimary, fontSize: 13 },
  textSelected: { color: COLORS.white, fontWeight: '600' },
});
