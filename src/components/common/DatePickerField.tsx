/**
 * Date field with a calendar popup. The value is always a YYYY-MM-DD string
 * (calendar date, no time zone), so callers keep their existing date format.
 */

import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import { buildMonthGrid, formatIsoDate, getLocalToday, parseIsoDate, shiftMonth } from '../../utils/dates';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

interface DatePickerFieldProps {
  label: string;
  /** YYYY-MM-DD, or empty when no date is chosen. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  /** Text shown while no date is chosen. */
  placeholder?: string;
  /** Shows a Clear button, for optional dates. */
  clearable?: boolean;
  /**
   * form: shares a row, e.g. beside another field (default). stacked: sits in a cell that
   * already sizes it. filter: a wrapping filter-bar cell.
   */
  variant?: 'form' | 'stacked' | 'filter';
}

export default function DatePickerField({ label, value, onChange, disabled = false, error, placeholder = 'YYYY-MM-DD', clearable = false, variant = 'form' }: DatePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: 0, month: 1 });
  const selected = parseIsoDate(value);
  const today = getLocalToday();

  const openCalendar = () => {
    const base = selected ?? parseIsoDate(today);
    if (base) setView({ year: base.year, month: base.month });
    setOpen(true);
  };

  const pick = (day: number) => {
    onChange(formatIsoDate(view.year, view.month, day));
    setOpen(false);
  };

  return (
    <View style={[styles.field, variant === 'stacked' && styles.stacked, variant === 'filter' && styles.filter]}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        accessibilityLabel={`${label}: ${value || 'not set'}. Choose date`}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={openCalendar}
        style={[styles.input, disabled && styles.inputDisabled, error ? styles.inputError : null]}
      >
        <Text style={value ? styles.valueText : styles.placeholder}>{value || placeholder}</Text>
        <MaterialIcons name="calendar-today" size={18} color={COLORS.textSecondary} />
      </TouchableOpacity>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close calendar">
          <Pressable style={styles.sheet}>
            <View style={styles.header}>
              <TouchableOpacity accessibilityLabel="Previous year" onPress={() => setView((v) => shiftMonth(v.year, v.month, -12))} style={styles.navButton}>
                <MaterialIcons name="keyboard-double-arrow-left" size={22} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityLabel="Previous month" onPress={() => setView((v) => shiftMonth(v.year, v.month, -1))} style={styles.navButton}>
                <MaterialIcons name="chevron-left" size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <Text style={styles.title}>{MONTH_NAMES[view.month - 1]} {view.year}</Text>
              <TouchableOpacity accessibilityLabel="Next month" onPress={() => setView((v) => shiftMonth(v.year, v.month, 1))} style={styles.navButton}>
                <MaterialIcons name="chevron-right" size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityLabel="Next year" onPress={() => setView((v) => shiftMonth(v.year, v.month, 12))} style={styles.navButton}>
                <MaterialIcons name="keyboard-double-arrow-right" size={22} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={styles.week}>
              {WEEKDAYS.map((day) => <Text key={day} style={styles.weekday}>{day}</Text>)}
            </View>
            {buildMonthGrid(view.year, view.month).map((week, weekIndex) => (
              <View key={weekIndex} style={styles.week}>
                {week.map((day, dayIndex) => {
                  if (day === null) return <View key={dayIndex} style={styles.cell} />;
                  const iso = formatIsoDate(view.year, view.month, day);
                  const isSelected = iso === value;
                  return (
                    <TouchableOpacity
                      key={dayIndex}
                      accessibilityLabel={iso}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => pick(day)}
                      style={[styles.cell, iso === today && styles.todayCell, isSelected && styles.selectedCell]}
                    >
                      <Text style={[styles.dayText, isSelected && styles.selectedText]}>{day}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
            <View style={styles.footer}>
              <TouchableOpacity accessibilityRole="button" onPress={() => { onChange(today); setOpen(false); }} style={styles.footerButton}>
                <Text style={styles.footerText}>Today</Text>
              </TouchableOpacity>
              {clearable && value ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => { onChange(''); setOpen(false); }} style={styles.footerButton}>
                  <Text style={styles.footerText}>Clear</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity accessibilityRole="button" onPress={() => setOpen(false)} style={styles.footerButton}>
                <Text style={styles.footerText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, marginBottom: 12, minWidth: 140 },
  stacked: { flex: 0, marginBottom: 0, minWidth: 0 },
  filter: { flex: 0, flexBasis: 220, flexGrow: 1, marginBottom: 0, minWidth: 0 },
  label: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 5 },
  input: {
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderColor: COLORS.borderLight,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  inputDisabled: { backgroundColor: COLORS.gray[100], opacity: 0.7 },
  inputError: { borderColor: COLORS.danger },
  valueText: { color: COLORS.textPrimary },
  placeholder: { color: COLORS.textDisabled },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  backdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.4)', flex: 1, justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: COLORS.surface, borderRadius: 8, maxWidth: 340, padding: 12, width: '100%' },
  header: { alignItems: 'center', flexDirection: 'row', marginBottom: 8 },
  navButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  title: { color: COLORS.textPrimary, flex: 1, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  week: { flexDirection: 'row' },
  weekday: { color: COLORS.textSecondary, flex: 1, fontSize: 12, paddingVertical: 6, textAlign: 'center' },
  cell: { alignItems: 'center', borderRadius: 20, flex: 1, height: 40, justifyContent: 'center' },
  todayCell: { borderColor: COLORS.primary, borderWidth: 1 },
  selectedCell: { backgroundColor: COLORS.primary },
  dayText: { color: COLORS.textPrimary, fontSize: 14 },
  selectedText: { color: COLORS.white, fontWeight: '700' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  footerButton: { justifyContent: 'center', minHeight: 40, paddingHorizontal: 12 },
  footerText: { color: COLORS.primary, fontWeight: '600' },
});
