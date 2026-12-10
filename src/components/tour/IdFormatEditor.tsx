/**
 * Pre-registration and Rider ID formats: the DEFAULT row and the selected
 * tour's override. Administrators edit; others view. Web-first.
 * See docs/design/tour-setup.md.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import {
  DEFAULT_ID_SEQUENCE_CONFIG_ID,
  getTourIdSequenceRows,
  saveIdSequenceConfig,
  tourIdSequenceConfigId,
  TourIdSequenceRows,
} from '../../services/api/idSequenceApi';
import type { IdSequenceConfig, IdSequenceKind, Tour } from '../../types/models';
import {
  fromIdFormatDraft,
  ID_SEQUENCE_KIND_LABELS,
  ID_SEQUENCE_KINDS,
  IdFormatDraft,
  nextIdPreview,
  resolveIdFormats,
  ResolvedIdFormats,
  toIdFormatDraft,
  validateIdFormat,
  validateIdFormats,
} from '../../utils/idFormat';
import { logger } from '../../utils/logger';
import StatusBanner from '../events/StatusBanner';

const TAG = 'IdFormatEditor';

const FIELDS: ReadonlyArray<{ key: keyof IdFormatDraft; label: string; numeric: boolean }> = [
  { key: 'prefix', label: 'Prefix', numeric: false },
  { key: 'startAt', label: 'Start at', numeric: true },
  { key: 'maxValue', label: 'Maximum', numeric: true },
  { key: 'padLength', label: 'Padding', numeric: true },
];

type Drafts = Record<IdSequenceKind, IdFormatDraft>;
type Scope = 'default' | 'tour';

function toDrafts(formats: ResolvedIdFormats): Drafts {
  return {
    PRE_REGISTRATION: toIdFormatDraft(formats.PRE_REGISTRATION),
    RIDER: toIdFormatDraft(formats.RIDER),
  };
}

function fromDrafts(drafts: Drafts): ResolvedIdFormats {
  return {
    PRE_REGISTRATION: fromIdFormatDraft(drafts.PRE_REGISTRATION),
    RIDER: fromIdFormatDraft(drafts.RIDER),
  };
}

function FormatRow({
  title,
  draft,
  editable,
  onChange,
  headerRight,
}: {
  title: string;
  draft: IdFormatDraft;
  editable: boolean;
  onChange: (draft: IdFormatDraft) => void;
  headerRight?: React.ReactNode;
}) {
  return (
    <View style={styles.kind}>
      <View style={styles.kindHeader}>
        <Text style={styles.kindTitle}>{title}</Text>
        {headerRight}
      </View>
      <View style={styles.fields}>
        {FIELDS.map((field) => (
          <View key={field.key} style={styles.field}>
            <Text style={styles.label}>{field.label}</Text>
            <TextInput
              accessibilityLabel={`${title} ${field.label}`}
              autoCapitalize={field.numeric ? 'none' : 'characters'}
              editable={editable}
              keyboardType={field.numeric ? 'number-pad' : 'default'}
              maxLength={field.numeric ? 6 : 4}
              onChangeText={(value) => onChange({ ...draft, [field.key]: field.numeric ? value : value.toUpperCase() })}
              style={[styles.input, !editable && styles.inputReadOnly]}
              value={draft[field.key]}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

export default function IdFormatEditor({ tour, readOnly }: { tour: Tour; readOnly: boolean }) {
  const { tourId } = tour;
  const locked = Boolean(tour.idSequenceLocked);
  const [rows, setRows] = useState<TourIdSequenceRows | null>(null);
  const [defaults, setDefaults] = useState<Drafts | null>(null);
  const [override, setOverride] = useState<Drafts | null>(null);
  const [overridden, setOverridden] = useState<Record<IdSequenceKind, boolean>>({
    PRE_REGISTRATION: false,
    RIDER: false,
  });
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState<Scope | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const loaded = await getTourIdSequenceRows(tourId, !readOnly);
      const base = resolveIdFormats(null, null, loaded.defaultRow?.config);
      setRows(loaded);
      setDefaults(toDrafts(base));
      setOverride(toDrafts(resolveIdFormats(null, loaded.tourRow?.config, base)));
      setOverridden({
        PRE_REGISTRATION: Boolean(loaded.tourRow?.config?.PRE_REGISTRATION),
        RIDER: Boolean(loaded.tourRow?.config?.RIDER),
      });
    } catch (error) {
      logger.warn(TAG, 'Loading ID formats failed', error);
      setLoadError(true);
    }
  }, [readOnly, tourId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) {
    return <StatusBanner kind="warning" message="ID formats are not available." primaryAction={{ label: 'Retry', onPress: () => void load() }} />;
  }
  if (!rows || !defaults || !override) return <ActivityIndicator color={COLORS.primary} style={styles.loader} />;

  const defaultFormats = fromDrafts(defaults);
  const overrideConfig: IdSequenceConfig = {};
  ID_SEQUENCE_KINDS.forEach((kind) => {
    if (overridden[kind]) overrideConfig[kind] = fromIdFormatDraft(override[kind]);
  });
  const effective = resolveIdFormats(tour.idSequenceConfig, overrideConfig, defaultFormats);
  const hasOverride = Object.keys(overrideConfig).length > 0;

  const save = async (scope: Scope) => {
    const isDefault = scope === 'default';
    const invalid = validateIdFormats(isDefault ? defaultFormats : effective);
    if (invalid) {
      setNotice({ kind: 'error', message: invalid });
      return;
    }
    const row = isDefault ? rows.defaultRow : rows.tourRow;
    setSaving(scope);
    setNotice(null);
    try {
      const outcome = await saveIdSequenceConfig(
        isDefault ? DEFAULT_ID_SEQUENCE_CONFIG_ID : tourIdSequenceConfigId(tourId),
        {
          config: isDefault ? defaultFormats : overrideConfig,
          // A new row accepts any version.
          version: row?.version ?? 0,
          enabled: true,
          ...(row?.description ? { description: row.description } : {}),
        },
      );
      if (outcome.kind === 'error') {
        setNotice({ kind: 'error', message: outcome.error.message });
        return;
      }
      await load();
      setNotice({ kind: 'info', message: isDefault ? 'Default formats saved.' : 'Tour formats saved.' });
    } catch (error) {
      logger.error(TAG, 'Saving ID formats failed', error);
      setNotice({ kind: 'error', message: 'Unable to save the ID formats. Please try again.' });
    } finally {
      setSaving(null);
    }
  };

  const saveButton = (scope: Scope, label: string, disabled = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={saving !== null || disabled}
      onPress={() => void save(scope)}
      style={[styles.button, (saving !== null || disabled) && styles.disabled]}
    >
      {saving === scope
        ? <ActivityIndicator color={COLORS.white} size="small" />
        : <Text style={styles.buttonText}>{label}</Text>}
    </TouchableOpacity>
  );

  const preview = (kind: IdSequenceKind) => {
    const format = effective[kind];
    if (validateIdFormat(format)) return '—';
    const issued = (kind === 'RIDER' ? tour.riderSeq : tour.preRegistrationSeq) ?? 0;
    const next = [nextIdPreview(format, issued), nextIdPreview(format, issued + 1)].filter(Boolean);
    return next.length > 0 ? next.join(' → ') : 'none left';
  };

  return (
    <View>
      <Text style={styles.sectionTitle}>ID formats</Text>
      {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}
      {ID_SEQUENCE_KINDS.map((kind) => (
        <Text key={kind} style={styles.preview}>
          Next {ID_SEQUENCE_KIND_LABELS[kind]}: {preview(kind)}
        </Text>
      ))}

      <Text style={styles.groupTitle}>This tour</Text>
      {locked ? (
        <StatusBanner kind="info" message="This tour has started issuing IDs, so its formats cannot change." />
      ) : (
        <Text style={styles.hint}>Switch on an ID to give this tour its own format.</Text>
      )}
      {ID_SEQUENCE_KINDS.map((kind) => {
        const own = !locked && overridden[kind];
        return (
          <FormatRow
            key={kind}
            title={ID_SEQUENCE_KIND_LABELS[kind]}
            draft={locked ? toIdFormatDraft(effective[kind]) : own ? override[kind] : defaults[kind]}
            editable={own && !readOnly && saving === null}
            onChange={(draft) => setOverride({ ...override, [kind]: draft })}
            headerRight={locked ? null : (
              <Switch
                accessibilityLabel={`Own ${ID_SEQUENCE_KIND_LABELS[kind]} format for this tour`}
                disabled={readOnly || saving !== null}
                onValueChange={(value) => setOverridden({ ...overridden, [kind]: value })}
                value={overridden[kind]}
              />
            )}
          />
        );
      })}
      {!locked && !readOnly && rows.tourRow && !hasOverride ? (
        <Text style={styles.hint}>
          A saved tour format cannot be removed. Keep an ID switched on and give it the default values instead.
        </Text>
      ) : null}
      {!locked && !readOnly ? saveButton('tour', 'Save tour formats', !hasOverride) : null}

      <Text style={styles.groupTitle}>Default for all tours</Text>
      {ID_SEQUENCE_KINDS.map((kind) => (
        <FormatRow
          key={kind}
          title={`Default ${ID_SEQUENCE_KIND_LABELS[kind]}`}
          draft={defaults[kind]}
          editable={!readOnly && saving === null}
          onChange={(draft) => setDefaults({ ...defaults, [kind]: draft })}
        />
      ))}
      {!readOnly ? saveButton('default', 'Save default formats') : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { marginTop: 16 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 8, marginTop: 18 },
  groupTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 4, marginTop: 14 },
  preview: { color: COLORS.textPrimary, fontSize: 14 },
  hint: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 6 },
  kind: { borderTopColor: COLORS.borderLight, borderTopWidth: 1, paddingVertical: 8 },
  kindHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 32 },
  kindTitle: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flexBasis: 100, flexGrow: 1 },
  label: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 5 },
  input: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.borderLight,
    borderWidth: 1,
    color: COLORS.textPrimary,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  inputReadOnly: { backgroundColor: COLORS.gray[100], color: COLORS.textSecondary },
  button: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    marginTop: 8,
    minWidth: 180,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  buttonText: { color: COLORS.white, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
