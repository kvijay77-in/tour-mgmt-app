/**
 * Activity settings beyond scanning rules: window dates, effect, decision
 * options, eligible applicant statuses, input fields and the notification
 * sent when the activity is recorded. See docs/design/events.md.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import type { NotificationRule } from '../../types/api';
import {
  ApplicantStatus,
  DecisionOption,
  EventActivity,
  ParticipantScope,
} from '../../types/models';
import { APPLICANT_STATUS_LABELS, APPLICANT_STATUSES } from '../../utils/applicantStatus';
import { EFFECT_LABELS, effectAllowsOptOut, effectOf, effectsForScope } from '../../utils/eventEffects';
import InputFieldsEditor from './InputFieldsEditor';
import DatePickerField from '../common/DatePickerField';
import { ApplicantStatusChips, formStyles, FormTextField, RuleSelectorField, SelectField } from './FormFields';

interface ActivityEffectFieldsProps {
  activity: EventActivity;
  scope: ParticipantScope;
  rules: NotificationRule[];
  /** Errors keyed `window`, `effect`, `decisionOptions`, `inputFields` */
  errors: Partial<Record<'window' | 'effect' | 'decisionOptions' | 'inputFields', string>>;
  wide: boolean;
  disabled: boolean;
  onChange: (patch: Partial<EventActivity>) => void;
}

const TARGET_STATUS_OPTIONS = APPLICANT_STATUSES.map((status) => ({
  value: status,
  label: APPLICANT_STATUS_LABELS[status],
}));

interface DecisionRowsProps {
  options: DecisionOption[];
  wide: boolean;
  disabled: boolean;
  error?: string;
  onChange: (options: DecisionOption[]) => void;
}

function DecisionRows({ options, wide, disabled, error, onChange }: DecisionRowsProps) {
  const update = (index: number, patch: Partial<DecisionOption>) =>
    onChange(options.map((option, position) => (position === index ? { ...option, ...patch } : option)));

  return (
    <View style={formStyles.field}>
      <Text style={formStyles.label}>Decision options</Text>
      {options.map((option, index) => (
        // Options have no stable ID while their value is being typed.
        <View key={index} style={wide ? styles.decisionRow : styles.decisionCard}>
          <View style={wide ? styles.flex : undefined}>
            <FormTextField
              label="Value"
              value={option.value}
              onChangeText={(value) => update(index, { value: value.toUpperCase() })}
              autoCapitalize="characters"
              editable={!disabled}
              placeholder="e.g. CONFIRM"
            />
          </View>
          <View style={wide ? styles.flex : undefined}>
            <FormTextField
              label="Button label"
              value={option.label}
              onChangeText={(label) => update(index, { label })}
              editable={!disabled}
              placeholder="e.g. Confirm"
            />
          </View>
          <View style={wide ? styles.flex : undefined}>
            <SelectField
              label="New status"
              value={option.targetStatus}
              options={TARGET_STATUS_OPTIONS}
              onChange={(targetStatus: ApplicantStatus) => update(index, { targetStatus })}
              disabled={disabled}
            />
          </View>
          {!disabled ? (
            <TouchableOpacity
              accessibilityLabel={`Remove decision option ${option.label || index + 1}`}
              accessibilityRole="button"
              onPress={() => onChange(options.filter((_, position) => position !== index))}
              style={styles.iconButton}
            >
              <MaterialIcons name="close" size={20} color={COLORS.danger} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {!disabled ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onChange([...options, { value: '', label: '', targetStatus: ApplicantStatus.CONFIRMED }])}
          style={styles.addLink}
        >
          <Text style={styles.addLinkText}>+ Add decision option</Text>
        </TouchableOpacity>
      ) : null}
      {error ? <Text style={formStyles.errorText}>{error}</Text> : null}
    </View>
  );
}

export default function ActivityEffectFields({
  activity,
  scope,
  rules,
  errors,
  wide,
  disabled,
  onChange,
}: ActivityEffectFieldsProps) {
  const isApplicant = scope === 'APPLICANT';
  const effects = effectsForScope(scope);
  const effect = effects.includes(effectOf(activity)) ? effectOf(activity) : 'NONE';

  return (
    <View>
      <View style={wide ? styles.columns : undefined}>
        <View style={wide ? styles.flex : undefined}>
          <SelectField
            label="Effect"
            value={effect}
            options={effects.map((item) => ({ value: item, label: EFFECT_LABELS[item] }))}
            onChange={(next) => onChange({
              effect: next,
              ...(effectAllowsOptOut(next) ? {} : { allowOptOut: false }),
            })}
            disabled={disabled}
            error={errors.effect}
          />
        </View>
        <View style={wide ? styles.flex : undefined}>
          <DatePickerField
            label="Opens on (optional)"
            value={activity.opensOn ?? ''}
            onChange={(opensOn) => onChange({ opensOn })}
            disabled={disabled}
            placeholder="Occurrence start"
            clearable
          />
        </View>
        <View style={wide ? styles.flex : undefined}>
          <DatePickerField
            label="Closes on (optional)"
            value={activity.closesOn ?? ''}
            onChange={(closesOn) => onChange({ closesOn })}
            disabled={disabled}
            placeholder="Occurrence end"
            clearable
          />
        </View>
      </View>
      {errors.window ? <Text style={formStyles.errorText}>{errors.window}</Text> : null}

      {effect === 'SET_STATUS' ? (
        <DecisionRows
          options={activity.decisionOptions ?? []}
          wide={wide}
          disabled={disabled}
          error={errors.decisionOptions}
          onChange={(decisionOptions) => onChange({ decisionOptions })}
        />
      ) : null}

      {isApplicant && effect !== 'CREATE_PARTICIPANT' ? (
        <ApplicantStatusChips
          label="Eligible applicant statuses"
          value={activity.eligibleStatuses ?? []}
          onChange={(eligibleStatuses) => onChange({ eligibleStatuses })}
          disabled={disabled}
          hint="None selected: every status except Registered and Withdrawn."
        />
      ) : null}

      <InputFieldsEditor
        value={activity.inputFields ?? []}
        scope={scope}
        wide={wide}
        disabled={disabled}
        error={errors.inputFields}
        onChange={(inputFields) => onChange({ inputFields })}
      />

      {isApplicant ? (
        <RuleSelectorField
          label="Notify the applicant when recorded"
          value={activity.notifyOnRecordRuleId ?? ''}
          rules={rules}
          disabled={disabled}
          onChange={(notifyOnRecordRuleId) => onChange({ notifyOnRecordRuleId })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: 16 },
  flex: { flex: 1, minWidth: 0 },
  decisionRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  decisionCard: {
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
    padding: 10,
  },
  iconButton: { alignItems: 'center', alignSelf: 'center', height: 44, justifyContent: 'center', width: 44 },
  addLink: { justifyContent: 'center', minHeight: 36 },
  addLinkText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
});
