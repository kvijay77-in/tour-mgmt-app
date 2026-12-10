import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { EVENT_VALIDATION_MESSAGES } from '../../constants/eventMessages';
import { UpsertActivityOverrideRequest } from '../../types/api';
import { IdCodeTypeConfig } from '../../types/config';
import { EventActivity, EventDefinition, EventOccurrence } from '../../types/models';
import { findActivityOverride } from '../../utils/eventActivity';
import { isApplicantEvent, isStaffOnlyEffect } from '../../utils/eventEffects';
import { activityWindow, formatOccurrenceLabel, occurrenceWindow, validateDateRange } from '../../utils/eventWindows';
import { buildOverrideRequest, OverrideForm, removesOverride } from '../../utils/overrideRequest';
import StatusBanner from './StatusBanner';
import TypeCodeMultiSelect, { formatTypeCodeNames } from './TypeCodeMultiSelect';

type TriState = 'inherit' | 'on' | 'off';

export interface ActivityOverrideEditorProps {
  visible: boolean;
  event: EventDefinition;
  activity: EventActivity | null;
  occurrence: EventOccurrence | null;
  typeOptions: IdCodeTypeConfig[];
  /** Side panel at ≥ DESKTOP_MIN_WIDTH, full-screen sheet below. */
  isDesktop: boolean;
  isSubmitting: boolean;
  /** Closed occurrence or offline */
  disabled?: boolean;
  errorMessage?: string | null;
  onSave: (request: UpsertActivityOverrideRequest) => void;
  onClose: () => void;
}

function toTriState(value: boolean | null | undefined): TriState {
  if (value === true) return 'on';
  if (value === false) return 'off';
  return 'inherit';
}

function fromTriState(value: TriState): boolean | null {
  if (value === 'on') return true;
  if (value === 'off') return false;
  return null;
}

interface SegmentedFieldProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ key: T; text: string }>;
  disabled: boolean;
  onChange: (value: T) => void;
  hint?: string;
}

function SegmentedField<T extends string>({ label, value, options, disabled, onChange, hint }: SegmentedFieldProps<T>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.segmented}>
        {options.map((option) => (
          <TouchableOpacity
            key={option.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: value === option.key, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.key)}
            style={[styles.segment, value === option.key && styles.segmentSelected]}
          >
            <Text style={[styles.segmentText, value === option.key && styles.segmentTextSelected]}>
              {option.text}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function triStateOptions(inheritedValue: boolean): Array<{ key: TriState; text: string }> {
  return [
    { key: 'inherit', text: `Inherit (${inheritedValue ? 'On' : 'Off'})` },
    { key: 'on', text: 'On' },
    { key: 'off', text: 'Off' },
  ];
}

export default function ActivityOverrideEditor({
  visible,
  event,
  activity,
  occurrence,
  typeOptions,
  isDesktop,
  isSubmitting,
  disabled = false,
  errorMessage,
  onSave,
  onClose,
}: ActivityOverrideEditorProps) {
  const insets = useSafeAreaInsets();
  const [enabled, setEnabled] = useState<TriState>('inherit');
  const [selfService, setSelfService] = useState<'inherit' | 'off'>('inherit');
  const [skipped, setSkipped] = useState<TriState>('inherit');
  const [narrowTypes, setNarrowTypes] = useState(false);
  const [typeCodes, setTypeCodes] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [typesError, setTypesError] = useState<string | null>(null);
  const [opensOn, setOpensOn] = useState('');
  const [closesOn, setClosesOn] = useState('');
  const [windowError, setWindowError] = useState<string | null>(null);
  const [disabledOptions, setDisabledOptions] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!visible || !activity) return;
    const override = findActivityOverride(occurrence, activity.activityId);
    setEnabled(toTriState(override?.enabled));
    setSelfService(override?.selfServiceAllowed === false ? 'off' : 'inherit');
    // A stored false means the same as inheriting.
    setSkipped(override?.skipped === true ? 'on' : 'inherit');
    setNarrowTypes(Array.isArray(override?.allowedTypeCodes));
    setTypeCodes(override?.allowedTypeCodes ?? []);
    setNote(override?.note ?? '');
    setTypesError(null);
    setOpensOn(override?.opensOn ?? '');
    setClosesOn(override?.closesOn ?? '');
    setWindowError(null);
    setDisabledOptions(override?.disabledInputOptions ?? {});
  }, [activity, occurrence, visible]);

  if (!activity || !occurrence) return null;

  const baseCodes = activity.allowedTypeCodes.length > 0 ? activity.allowedTypeCodes : event.defaultAllowedTypeCodes;
  const isApplicant = isApplicantEvent(event);
  const staffOnly = isStaffOnlyEffect(activity.effect);
  const inheritedWindow = activityWindow(occurrence, activity);
  const optionFields = (activity.inputFields ?? []).filter((field) => field.options?.length);
  const fieldsDisabled = disabled || isSubmitting;

  const form: OverrideForm = {
    activityId: activity.activityId,
    enabled: fromTriState(enabled),
    selfServiceOff: selfService === 'off',
    skipped: fromTriState(skipped),
    allowedTypeCodes: !isApplicant && narrowTypes ? typeCodes : null,
    note,
    opensOn,
    closesOn,
    disabledInputOptions: disabledOptions,
  };
  const request = buildOverrideRequest(
    form,
    findActivityOverride(occurrence, activity.activityId),
    activity.inputFields ?? [],
  );

  const toggleOption = (fieldKey: string, value: string) => {
    setDisabledOptions((current) => {
      const off = current[fieldKey] ?? [];
      return {
        ...current,
        [fieldKey]: off.includes(value) ? off.filter((item) => item !== value) : [...off, value],
      };
    });
  };

  const handleSave = () => {
    const outer = occurrenceWindow(occurrence);
    let dateError = validateDateRange(opensOn, closesOn, { within: outer, withinLabel: 'occurrence' });
    if (!dateError) {
      // One side may be inherited and still leave the window never open.
      const resolved = activityWindow(occurrence, activity, request);
      dateError = validateDateRange(resolved.opensOn, resolved.closesOn);
    }
    setWindowError(dateError);
    const typesMissing = !isApplicant && narrowTypes && typeCodes.length === 0;
    setTypesError(typesMissing ? EVENT_VALIDATION_MESSAGES.OVERRIDE_TYPES_REQUIRED : null);
    if (dateError || typesMissing) return;
    onSave(request);
  };

  const content = (
    <View style={[styles.panel, isDesktop ? styles.panelDesktop : styles.panelMobile, { paddingTop: isDesktop ? 0 : insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={1}>Adjust for this occurrence</Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {activity.name} · {formatOccurrenceLabel(occurrence)}
          </Text>
        </View>
        <TouchableOpacity accessibilityLabel="Close override editor" accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
          <MaterialIcons name="close" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 16 }]}>
        {errorMessage ? <StatusBanner kind="error" message={errorMessage} /> : null}

        <SegmentedField
          label="Enabled"
          value={enabled}
          options={triStateOptions(activity.enabled)}
          disabled={fieldsDisabled}
          onChange={setEnabled}
        />
        <SegmentedField
          label="Self-service"
          value={staffOnly ? 'off' : selfService}
          options={[
            { key: 'inherit', text: 'Follow definition' },
            { key: 'off', text: 'Not allowed' },
          ]}
          disabled={fieldsDisabled || staffOnly}
          onChange={setSelfService}
          hint={staffOnly ? 'Only staff can record this activity.' : undefined}
        />
        <SegmentedField
          label="Skipped"
          value={skipped}
          options={triStateOptions(false)}
          disabled={fieldsDisabled}
          onChange={setSkipped}
        />

        <View style={styles.field}>
          <View style={styles.dateRow}>
            {([
              ['Opens on', opensOn, setOpensOn, inheritedWindow.opensOn],
              ['Closes on', closesOn, setClosesOn, inheritedWindow.closesOn],
            ] as const).map(([label, value, setValue, inherited]) => (
              <View key={label} style={styles.dateCell}>
                <Text style={styles.label}>{label} (YYYY-MM-DD)</Text>
                <TextInput
                  accessibilityLabel={label}
                  editable={!fieldsDisabled}
                  onChangeText={(text) => {
                    setValue(text);
                    setWindowError(null);
                  }}
                  placeholder={inherited}
                  placeholderTextColor={COLORS.textDisabled}
                  style={[styles.input, windowError ? styles.inputError : null]}
                  value={value}
                />
              </View>
            ))}
          </View>
          {windowError
            ? <Text style={styles.errorText}>{windowError}</Text>
            : <Text style={styles.hint}>Leave blank to follow the definition.</Text>}
        </View>

        {optionFields.map((field) => (
          <View key={field.key} style={styles.field}>
            <Text style={styles.label}>{field.label} — options offered</Text>
            <View style={styles.chips}>
              {field.options?.map((option) => {
                const offered = !disabledOptions[field.key]?.includes(option.value);
                return (
                  <TouchableOpacity
                    key={option.value}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: offered, disabled: fieldsDisabled }}
                    disabled={fieldsDisabled}
                    onPress={() => toggleOption(field.key, option.value)}
                    style={[styles.chip, offered && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, offered && styles.chipTextSelected]}>{option.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}

        {!isApplicant ? (
          <View style={styles.field}>
            <Text style={styles.label}>Allowed ID types</Text>
            <View style={styles.segmented}>
              {[false, true].map((narrow) => (
                <TouchableOpacity
                  key={String(narrow)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: narrowTypes === narrow, disabled: fieldsDisabled }}
                  disabled={fieldsDisabled}
                  onPress={() => {
                    setNarrowTypes(narrow);
                    setTypesError(null);
                  }}
                  style={[styles.segment, narrowTypes === narrow && styles.segmentSelected]}
                >
                  <Text style={[styles.segmentText, narrowTypes === narrow && styles.segmentTextSelected]}>
                    {narrow ? 'Narrow for this day' : 'Inherit'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {!narrowTypes ? (
              <Text style={styles.hint}>Inherits: {formatTypeCodeNames(baseCodes, typeOptions) || 'none'}</Text>
            ) : (
              <TypeCodeMultiSelect
                label="Allowed on this occurrence"
                options={typeOptions}
                allowedCodes={baseCodes}
                value={typeCodes}
                onChange={(codes) => {
                  setTypeCodes(codes);
                  setTypesError(null);
                }}
                disabled={fieldsDisabled}
                error={typesError ?? undefined}
              />
            )}
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>Note</Text>
          <TextInput
            accessibilityLabel="Override note"
            editable={!fieldsDisabled}
            multiline
            onChangeText={setNote}
            placeholder="Reason for the change on this day"
            placeholderTextColor={COLORS.textDisabled}
            style={[styles.input, styles.noteInput]}
            value={note}
          />
        </View>

        {removesOverride(request) ? (
          <Text style={styles.hint}>No override fields are set — saving removes this activity&apos;s override for this occurrence.</Text>
        ) : null}

        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" onPress={onClose} style={styles.cancelButton}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={fieldsDisabled}
            onPress={handleSave}
            style={[styles.saveButton, fieldsDisabled && styles.disabledButton]}
          >
            {isSubmitting ? <ActivityIndicator color={COLORS.white} size="small" /> : <Text style={styles.saveText}>Save</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );

  if (isDesktop) {
    return (
      <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
        <View style={styles.desktopOverlay}>
          <TouchableOpacity accessibilityLabel="Close override editor" activeOpacity={1} onPress={onClose} style={styles.desktopBackdrop} />
          {content}
        </View>
      </Modal>
    );
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} visible={visible}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  desktopOverlay: { backgroundColor: 'rgba(0, 0, 0, 0.35)', flex: 1, flexDirection: 'row' },
  desktopBackdrop: { flex: 1 },
  panel: { backgroundColor: COLORS.surface },
  panelDesktop: { borderLeftColor: COLORS.border, borderLeftWidth: 1, height: '100%', maxWidth: '100%', width: 440 },
  panelMobile: { flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    padding: 16,
  },
  headerText: { flex: 1, minWidth: 0 },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
  subtitle: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  closeButton: { padding: 4 },
  body: { padding: 16 },
  field: { marginBottom: 16 },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  segmented: { backgroundColor: COLORS.gray[200], borderRadius: 6, flexDirection: 'row', padding: 3 },
  segment: { alignItems: 'center', borderRadius: 4, flex: 1, minHeight: 40, justifyContent: 'center', paddingHorizontal: 8 },
  segmentSelected: { backgroundColor: COLORS.surface },
  segmentText: { color: COLORS.textSecondary, fontSize: 13, textAlign: 'center' },
  segmentTextSelected: { color: COLORS.primary, fontWeight: '700' },
  hint: { color: COLORS.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 6 },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteInput: { minHeight: 72, textAlignVertical: 'top' },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  dateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  dateCell: { flexBasis: 160, flexGrow: 1 },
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
  actions: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end', marginTop: 16 },
  cancelButton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 14 },
  cancelText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  saveButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: 16,
  },
  saveText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  disabledButton: { opacity: 0.6 },
});
