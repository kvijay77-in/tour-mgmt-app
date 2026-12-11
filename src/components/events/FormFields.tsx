/**
 * Form controls shared by the event definition editor and its sub-editors:
 * text field, toggle, dropdown select, applicant status chips and the
 * notification rule picker.
 */

import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import type { NotificationRule } from '../../types/api';
import { ApplicantStatus } from '../../types/models';
import { APPLICANT_STATUS_LABELS, APPLICANT_STATUSES } from '../../utils/applicantStatus';

interface FormTextFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  placeholder?: string;
  editable?: boolean;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'characters' | 'sentences';
  keyboardType?: 'default' | 'number-pad';
  maxLength?: number;
}

export function FormTextField({
  label,
  value,
  onChangeText,
  error,
  placeholder,
  editable = true,
  multiline,
  autoCapitalize,
  keyboardType,
  maxLength,
}: FormTextFieldProps) {
  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        editable={editable}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textDisabled}
        style={[
          formStyles.input,
          multiline && formStyles.multiline,
          !editable && formStyles.inputReadOnly,
          error ? formStyles.inputError : null,
        ]}
        value={value}
      />
      {error ? <Text style={formStyles.errorText}>{error}</Text> : null}
    </View>
  );
}

interface FormToggleProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function FormToggle({ label, value, onChange, disabled }: FormToggleProps) {
  return (
    <View style={formStyles.toggle}>
      <Switch accessibilityLabel={label} disabled={disabled} onValueChange={onChange} value={value} />
      <Text style={formStyles.toggleLabel}>{label}</Text>
    </View>
  );
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  disabled?: boolean;
  error?: string;
  hint?: string;
}

/** Dropdown that opens its choices in a modal sheet. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  error,
  hint,
}: SelectFieldProps<T>) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((option) => option.value === value)?.label ?? value;
  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>{label}</Text>
      <TouchableOpacity
        accessibilityLabel={`${label}: ${selectedLabel}`}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[formStyles.dropdown, disabled && formStyles.dropdownDisabled, error ? formStyles.inputError : null]}
      >
        <Text style={formStyles.dropdownText}>{selectedLabel}</Text>
        <MaterialIcons name="arrow-drop-down" size={22} color={COLORS.textSecondary} />
      </TouchableOpacity>
      <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
        <TouchableOpacity
          accessibilityLabel="Close"
          activeOpacity={1}
          onPress={() => setOpen(false)}
          style={formStyles.dropdownBackdrop}
        >
          <View style={formStyles.dropdownSheet}>
            <Text style={formStyles.sectionLabel}>{label}</Text>
            <ScrollView>
              {options.map((option) => {
                const isSelected = option.value === value;
                return (
                  <TouchableOpacity
                    key={option.value || 'none'}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    style={formStyles.dropdownOption}
                  >
                    <Text style={[formStyles.dropdownText, isSelected && formStyles.dropdownTextSelected]}>
                      {option.label}
                    </Text>
                    {isSelected ? <MaterialIcons name="check" size={18} color={COLORS.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
      {hint ? <Text style={formStyles.hint}>{hint}</Text> : null}
      {error ? <Text style={formStyles.errorText}>{error}</Text> : null}
    </View>
  );
}

interface RuleSelectorFieldProps {
  label: string;
  value: string;
  rules: NotificationRule[];
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
}

export function RuleSelectorField({ label, value, rules, disabled, error, onChange }: RuleSelectorFieldProps) {
  const enabled = rules.filter((rule) => rule.enabled);
  const options = [
    { value: '', label: 'None' },
    ...enabled.map((rule) => ({ value: rule.ruleId, label: rule.ruleId })),
  ];
  return (
    <SelectField
      disabled={disabled}
      error={error}
      hint={enabled.length === 0 ? 'No enabled notification rules available.' : undefined}
      label={label}
      onChange={onChange}
      options={options}
      value={value.trim()}
    />
  );
}

interface ApplicantStatusChipsProps {
  label: string;
  value: readonly ApplicantStatus[];
  onChange: (value: ApplicantStatus[]) => void;
  disabled?: boolean;
  error?: string;
  hint?: string;
}

/** Multi-select over the applicant statuses, kept in display order. */
export function ApplicantStatusChips({ label, value, onChange, disabled, error, hint }: ApplicantStatusChipsProps) {
  const toggle = (status: ApplicantStatus) => {
    const next = value.includes(status) ? value.filter((item) => item !== status) : [...value, status];
    onChange(APPLICANT_STATUSES.filter((item) => next.includes(item)));
  };
  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>{label}</Text>
      <View style={formStyles.chips}>
        {APPLICANT_STATUSES.map((status) => {
          const selected = value.includes(status);
          return (
            <TouchableOpacity
              key={status}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => toggle(status)}
              style={[formStyles.chip, selected && formStyles.chipSelected]}
            >
              <Text style={[formStyles.chipText, selected && formStyles.chipTextSelected]}>
                {APPLICANT_STATUS_LABELS[status]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {hint ? <Text style={formStyles.hint}>{hint}</Text> : null}
      {error ? <Text style={formStyles.errorText}>{error}</Text> : null}
    </View>
  );
}

export const formStyles = StyleSheet.create({
  field: { marginBottom: 12 },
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
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  inputReadOnly: { backgroundColor: COLORS.gray[100], color: COLORS.textSecondary },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  hint: { color: COLORS.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 2 },
  sectionLabel: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700', marginBottom: 4 },
  toggle: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 },
  toggleLabel: { color: COLORS.textPrimary, fontSize: 14 },
  dropdown: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 42,
    paddingHorizontal: 12,
  },
  dropdownDisabled: { backgroundColor: COLORS.gray[100], opacity: 0.6 },
  dropdownText: { color: COLORS.textPrimary, fontSize: 14 },
  dropdownTextSelected: { color: COLORS.primary, fontWeight: '700' },
  dropdownBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  dropdownSheet: {
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    maxHeight: '70%',
    maxWidth: 420,
    padding: 16,
    width: '100%',
  },
  dropdownOption: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 44 },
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
  chipText: { color: COLORS.textPrimary, fontSize: 13 },
  chipTextSelected: { color: COLORS.white, fontWeight: '600' },
});
