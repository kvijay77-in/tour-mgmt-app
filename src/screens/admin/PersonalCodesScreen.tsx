/**
 * Personal codes (MANAGE_PERSONAL_CODES, Administrator only): search rider
 * profiles and set or clear their personal code. Web-first table with inline
 * edit; a list with an edit modal on narrow screens. Online-only.
 * See docs/design/rider-profile.md.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { EventMessageKind } from '../../constants/eventMessages';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useAuth } from '../../context/AuthContext';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { useOffline } from '../../context/OfflineContext';
import { useTour } from '../../context/TourContext';
import { searchRiderProfiles, updatePersonalCode } from '../../services/api/adminProfilesApi';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { getEnabledIdCodeFormat } from '../../services/database/appConfigStore';
import type { IdCodeFormatConfig } from '../../types/config';
import { AdminRiderProfileSummary, Permission } from '../../types/models';
import { logger } from '../../utils/logger';
import { hasPermission } from '../../utils/permissions';
import { normalizePersonalCode, personalCodeHint, validatePersonalCode } from '../../utils/personalCode';
import EventScreenHeader from '../../components/events/EventScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';

const TAG = 'PersonalCodesScreen';
const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 400;

interface Props {
  /** Start with the list narrowed to the selected tour */
  tourOnly?: boolean;
  onBack: () => void;
}

interface EditorProps {
  profile: AdminRiderProfileSummary;
  format: IdCodeFormatConfig | null;
  onSaved: (updated: AdminRiderProfileSummary) => void;
  onCancel: () => void;
}

function CodeEditor({ profile, format, onSaved, onCancel }: EditorProps) {
  const [value, setValue] = useState(profile.personalCode ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const label = profile.name ?? profile.email ?? profile.profileId;

  const save = async (code: string | null) => {
    if (code !== null) {
      const invalid = validatePersonalCode(code, format);
      if (invalid) {
        setError(invalid);
        return;
      }
    }
    setError(null);
    setIsSaving(true);
    try {
      const outcome = await updatePersonalCode(profile.profileId, code);
      if (outcome.kind === 'error') setError(outcome.error.message);
      else onSaved(outcome.data);
    } catch (err) {
      logger.error(TAG, 'Saving personal code failed', err);
      setError(describeUnexpectedEventError(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={styles.editor}>
      <View style={styles.editorRow}>
        <TextInput
          accessibilityLabel={`Personal code for ${label}`}
          autoCapitalize="characters"
          autoFocus
          editable={!isSaving}
          maxLength={20}
          onChangeText={(text) => {
            setValue(text.toUpperCase());
            setError(null);
          }}
          style={[styles.input, styles.codeInput, error ? styles.inputError : null]}
          value={value}
        />
        <TouchableOpacity
          accessibilityRole="button"
          disabled={isSaving || !value.trim()}
          onPress={() => void save(normalizePersonalCode(value))}
          style={[styles.primaryButton, (isSaving || !value.trim()) && styles.disabled]}
        >
          {isSaving ? <ActivityIndicator color={COLORS.white} size="small" /> : <Text style={styles.primaryText}>Save</Text>}
        </TouchableOpacity>
        {profile.personalCode ? (
          <TouchableOpacity accessibilityRole="button" disabled={isSaving} onPress={() => void save(null)} style={styles.linkButton}>
            <Text style={styles.dangerText}>Clear</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity accessibilityRole="button" disabled={isSaving} onPress={onCancel} style={styles.linkButton}>
          <Text style={styles.secondaryText}>Cancel</Text>
        </TouchableOpacity>
      </View>
      {error
        ? <Text style={styles.errorText}>{error}</Text>
        : <Text style={styles.hint}>{personalCodeHint(format)}</Text>}
    </View>
  );
}

export default function PersonalCodesScreen({ tourOnly: initialTourOnly = false, onBack }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const { user } = useAuth();
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const { refreshRiderNames } = useNameDirectory();
  const allowed = user ? hasPermission(user.userRole, Permission.MANAGE_PERSONAL_CODES) : false;

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [tourOnly, setTourOnly] = useState(initialTourOnly);
  const [items, setItems] = useState<AdminRiderProfileSummary[]>([]);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{ kind: EventMessageKind; message: string } | null>(null);
  const [format, setFormat] = useState<IdCodeFormatConfig | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const requestId = useRef(0);
  const filterTourId = tourOnly ? tour?.tourId : undefined;

  useEffect(() => {
    getEnabledIdCodeFormat()
      .then(setFormat)
      .catch((error) => logger.warn(TAG, 'ID code format unavailable', error));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async (token: string | null) => {
    if (!allowed || isOffline) {
      setIsLoading(false);
      return;
    }
    const current = requestId.current + 1;
    requestId.current = current;
    setIsLoading(true);
    setBanner(null);
    try {
      const outcome = await searchRiderProfiles({
        search: query || undefined,
        missingPersonalCode: missingOnly,
        tourId: filterTourId,
        limit: PAGE_SIZE,
        nextToken: token ?? undefined,
      });
      if (current !== requestId.current) return;
      if (outcome.kind === 'error') {
        setBanner({ kind: outcome.error.kind, message: outcome.error.message });
        return;
      }
      setItems((existing) => (token ? [...existing, ...outcome.data.items] : outcome.data.items));
      setNextToken(outcome.data.nextToken ?? null);
    } catch (error) {
      logger.error(TAG, 'Searching rider profiles failed', error);
      if (current === requestId.current) setBanner({ kind: 'error', message: describeUnexpectedEventError(error) });
    } finally {
      if (current === requestId.current) setIsLoading(false);
    }
  }, [allowed, filterTourId, isOffline, missingOnly, query]);

  useEffect(() => {
    setItems([]);
    setNextToken(null);
    setEditingId(null);
    void load(null);
  }, [load]);

  const handleSaved = (updated: AdminRiderProfileSummary) => {
    setItems((existing) => existing.map((item) => (item.profileId === updated.profileId ? updated : item)));
    setEditingId(null);
    // QR personal-code mapping comes from the name directory.
    void refreshRiderNames();
  };

  if (!allowed) {
    return (
      <View style={styles.container}>
        <EventScreenHeader title="Personal codes" onBack={onBack} />
        <StatusBanner kind="error" message="Only administrators can manage personal codes." />
      </View>
    );
  }

  const editing = editingId ? items.find((item) => item.profileId === editingId) ?? null : null;
  const editor = (profile: AdminRiderProfileSummary) => (
    <CodeEditor
      key={profile.profileId}
      profile={profile}
      format={format}
      onSaved={handleSaved}
      onCancel={() => setEditingId(null)}
    />
  );

  const renderItem = ({ item }: { item: AdminRiderProfileSummary }) => {
    const code = item.personalCode ?? 'Missing';
    if (!isDesktop) {
      return (
        <TouchableOpacity
          accessibilityLabel={`Edit personal code of ${item.name ?? item.email ?? item.profileId}`}
          accessibilityRole="button"
          onPress={() => setEditingId(item.profileId)}
          style={styles.card}
        >
          <View style={styles.flex}>
            <Text style={styles.name}>{item.name ?? 'Unknown'}</Text>
            <Text style={styles.hint}>{item.email}</Text>
          </View>
          <Text style={item.personalCode ? styles.code : styles.missing}>{code}</Text>
        </TouchableOpacity>
      );
    }
    return (
      <View style={styles.row}>
        <Text numberOfLines={1} style={[styles.name, styles.colName]}>{item.name ?? 'Unknown'}</Text>
        <Text numberOfLines={1} style={[styles.cell, styles.colEmail]}>{item.email}</Text>
        <View style={styles.colCode}>
          {editingId === item.profileId ? editor(item) : (
            <View style={styles.editorRow}>
              <Text style={[item.personalCode ? styles.code : styles.missing, styles.flex]}>{code}</Text>
              <TouchableOpacity
                accessibilityLabel={`Edit personal code of ${item.name ?? item.email ?? item.profileId}`}
                accessibilityRole="button"
                onPress={() => setEditingId(item.profileId)}
                style={styles.linkButton}
              >
                <Text style={styles.linkText}>Edit</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    );
  };

  const header = (
    <View>
      {isOffline ? <StatusBanner kind="warning" message="Personal codes require a connection." /> : null}
      {banner ? (
        <StatusBanner kind={banner.kind} message={banner.message} primaryAction={{ label: 'Retry', onPress: () => void load(null) }} />
      ) : null}
      <TextInput
        accessibilityLabel="Search rider profiles"
        onChangeText={setSearch}
        placeholder="Search name, email or code"
        placeholderTextColor={COLORS.textDisabled}
        style={[styles.input, styles.search]}
        value={search}
      />
      <View style={styles.filters}>
        <View style={styles.toggle}>
          <Switch accessibilityLabel="Missing code only" onValueChange={setMissingOnly} value={missingOnly} />
          <Text style={styles.cell}>Missing code only</Text>
        </View>
        {tour ? (
          <View style={styles.toggle}>
            <Switch accessibilityLabel={`Only riders of ${tour.name}`} onValueChange={setTourOnly} value={tourOnly} />
            <Text style={styles.cell}>Only riders of {tour.name}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <EventScreenHeader title="Personal codes" onBack={onBack} />
      <FlatList
        contentContainerStyle={styles.content}
        data={items}
        extraData={editingId}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.profileId}
        ListHeaderComponent={header}
        ListEmptyComponent={isLoading ? null : <Text style={styles.empty}>No profiles found.</Text>}
        ListFooterComponent={isLoading
          ? <ActivityIndicator color={COLORS.primary} style={styles.footer} />
          : nextToken ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => void load(nextToken)} style={styles.footer}>
              <Text style={styles.linkText}>Load more</Text>
            </TouchableOpacity>
          ) : null}
        renderItem={renderItem}
      />

      {!isDesktop && editing ? (
        <Modal animationType="fade" onRequestClose={() => setEditingId(null)} transparent visible>
          <View style={styles.overlay}>
            <View style={styles.dialog}>
              <Text style={styles.name}>{editing.name ?? editing.email ?? 'Unknown'}</Text>
              {editor(editing)}
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 1000, padding: 16, paddingBottom: 32, width: '100%' },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  inputError: { borderColor: COLORS.danger },
  search: { marginBottom: 10 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginBottom: 10 },
  toggle: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 },
  row: {
    alignItems: 'center',
    borderBottomColor: COLORS.borderLight,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 52,
    paddingVertical: 6,
  },
  card: {
    alignItems: 'center',
    borderBottomColor: COLORS.borderLight,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
  },
  flex: { flex: 1, minWidth: 0 },
  colName: { flex: 1, minWidth: 0 },
  colEmail: { flex: 1.5, minWidth: 0 },
  colCode: { flex: 2, minWidth: 0 },
  name: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  cell: { color: COLORS.textPrimary, fontSize: 13 },
  code: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '700' },
  missing: { color: COLORS.warning, fontSize: 13, fontWeight: '600' },
  editor: { alignSelf: 'stretch' },
  editorRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  codeInput: { minWidth: 140 },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
  },
  primaryText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  linkButton: { justifyContent: 'center', minHeight: 40, paddingHorizontal: 8 },
  linkText: { color: COLORS.primary, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  dangerText: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
  secondaryText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  hint: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  footer: { justifyContent: 'center', minHeight: 44 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
  overlay: { backgroundColor: 'rgba(0,0,0,0.5)', flex: 1, justifyContent: 'center', padding: 16 },
  dialog: { backgroundColor: COLORS.surface, borderRadius: 12, gap: 10, padding: 20 },
});
