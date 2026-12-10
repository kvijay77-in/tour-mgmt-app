/**
 * Editor of an activity's input fields: what the participant (or staff) fills
 * in when the activity is recorded. See docs/design/events.md.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import type { InputField, InputFieldType, InputOption, ParticipantScope } from '../../types/models';
import { INPUT_FIELD_TYPE_LABELS, inputTypesForScope, MAX_INPUT_FIELDS, MAX_INPUT_OPTIONS } from '../../utils/eventEffects';
import { ApplicantStatusChips, formStyles, FormTextField, FormToggle, SelectField } from './FormFields';

interface InputFieldsEditorProps {
  value: InputField[];
  scope: ParticipantScope;
  wide: boolean;
  disabled: boolean;
  error?: string;
  onChange: (fields: InputField[]) => void;
}

const hasOptions = (type: InputFieldType) => type === 'SELECT' || type === 'MULTI_SELECT';

function replaceAt<T>(items: readonly T[], index: number, item: T): T[] {
  return items.map((current, position) => (position === index ? item : current));
}

interface OptionRowsProps {
  options: InputOption[];
  fieldNumber: number;
  disabled: boolean;
  onChange: (options: InputOption[]) => void;
}

function OptionRows({ options, fieldNumber, disabled, onChange }: OptionRowsProps) {
  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>Options</Text>
      {options.map((option, index) => (
        // Options have no stable ID while their value is being typed.
        <View key={index} style={styles.optionRow}>
          <View style={styles.flex}>
            <FormTextField
              label={`Value ${index + 1}`}
              value={option.value}
              onChangeText={(value) => onChange(replaceAt(options, index, { ...option, value }))}
              autoCapitalize="characters"
              editable={!disabled}
              placeholder="e.g. L"
            />
          </View>
          <View style={styles.flex}>
            <FormTextField
              label={`Label ${index + 1}`}
              value={option.label}
              onChangeText={(label) => onChange(replaceAt(options, index, { ...option, label }))}
              editable={!disabled}
              placeholder="e.g. Large"
            />
          </View>
          {!disabled ? (
            <TouchableOpacity
              accessibilityLabel={`Remove option ${index + 1} of field ${fieldNumber}`}
              accessibilityRole="button"
              onPress={() => onChange(options.filter((_, position) => position !== index))}
              style={styles.iconButton}
            >
              <MaterialIcons name="close" size={20} color={COLORS.danger} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {!disabled && options.length < MAX_INPUT_OPTIONS ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onChange([...options, { value: '', label: '' }])}
          style={styles.addLink}
        >
          <Text style={styles.addLinkText}>+ Add option</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export default function InputFieldsEditor({ value, scope, wide, disabled, error, onChange }: InputFieldsEditorProps) {
  const typeOptions = inputTypesForScope(scope).map((type) => ({ value: type, label: INPUT_FIELD_TYPE_LABELS[type] }));

  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>Input fields</Text>
      {value.length === 0 ? <Text style={formStyles.hint}>No inputs are collected.</Text> : null}
      {value.map((field, index) => {
        const update = (patch: Partial<InputField>) => onChange(replaceAt(value, index, { ...field, ...patch }));
        return (
          // Fields have no stable ID while their key is being typed.
          <View key={index} style={styles.card}>
            <View style={wide ? styles.columns : undefined}>
              <View style={wide ? styles.flex : undefined}>
                <FormTextField
                  label="Key"
                  value={field.key}
                  onChangeText={(key) => update({ key })}
                  autoCapitalize="none"
                  editable={!disabled}
                  placeholder="e.g. jerseySize"
                />
              </View>
              <View style={wide ? styles.flex : undefined}>
                <FormTextField
                  label="Label"
                  value={field.label}
                  onChangeText={(label) => update({ label })}
                  editable={!disabled}
                  placeholder="e.g. Jersey size"
                />
              </View>
              <View style={wide ? styles.flex : undefined}>
                <SelectField
                  label="Type"
                  value={field.type}
                  options={typeOptions}
                  onChange={(type) => update({ type })}
                  disabled={disabled}
                />
              </View>
            </View>

            {hasOptions(field.type) ? (
              <OptionRows
                options={field.options ?? []}
                fieldNumber={index + 1}
                disabled={disabled}
                onChange={(options) => update({ options })}
              />
            ) : null}
            {field.type === 'PARTICIPANT_REF' ? (
              <ApplicantStatusChips
                label="Applicants who may be named (status)"
                value={field.refAllowedStatuses ?? []}
                onChange={(refAllowedStatuses) => update({ refAllowedStatuses })}
                disabled={disabled}
              />
            ) : null}
            {field.type === 'TEXT' ? (
              <FormTextField
                label="Maximum length (1–2000, default 500)"
                value={field.maxLength === undefined ? '' : String(field.maxLength)}
                onChangeText={(text) => {
                  const digits = text.replace(/\D/g, '');
                  update({ maxLength: digits ? Number(digits) : undefined });
                }}
                editable={!disabled}
                keyboardType="number-pad"
              />
            ) : null}

            <View style={styles.footer}>
              <FormToggle
                label="Required"
                value={field.required}
                onChange={(required) => update({ required })}
                disabled={disabled}
              />
              {!disabled ? (
                <TouchableOpacity
                  accessibilityLabel={`Remove input field ${field.label || index + 1}`}
                  accessibilityRole="button"
                  onPress={() => onChange(value.filter((_, position) => position !== index))}
                  style={styles.iconButton}
                >
                  <MaterialIcons name="delete-outline" size={20} color={COLORS.danger} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        );
      })}
      {!disabled && value.length < MAX_INPUT_FIELDS ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onChange([...value, { key: '', label: '', type: 'TEXT', required: false }])}
          style={styles.addLink}
        >
          <Text style={styles.addLinkText}>+ Add input field</Text>
        </TouchableOpacity>
      ) : null}
      {error ? <Text style={formStyles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.gray[50],
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
    padding: 10,
  },
  columns: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  optionRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  footer: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  iconButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  addLink: { justifyContent: 'center', minHeight: 36 },
  addLinkText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
});
