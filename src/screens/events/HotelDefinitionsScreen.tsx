/**
 * Hotel definitions (MANAGE_HOTEL_ALLOCATIONS, responsive, online-only):
 * the tour's hotel master list with create/edit. Lives under Tour setup on
 * Home; room allocation for these hotels is the Hotels screen
 * (HotelManagementScreen).
 *
 * See docs/Event-Engine-Design.md § HotelManagementScreen.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS } from '../../constants/colors';
import { EventMessageKind, HOTEL_MESSAGES } from '../../constants/eventMessages';
import { useOffline } from '../../context/OfflineContext';
import { useTour } from '../../context/TourContext';
import { goHomeAction, useVisibleModules } from '../../navigation/modules';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { createHotel, listHotels, updateHotel } from '../../services/api/hotelsApi';
import { UpdateHotelRequest } from '../../types/api';
import { Hotel } from '../../types/models';
import { AppStackParamList } from '../../types/navigation';
import { logger } from '../../utils/logger';
import ScreenHeader, { HeaderIconButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';

const TAG = 'HotelDefinitionsScreen';
const TOAST_DURATION_MS = 4000;
const HOTEL_ID_PATTERN = /^HTL-[A-Z]{3}-\d{2}$/;

interface HotelDefinitionsScreenProps {
  navigation: NativeStackNavigationProp<AppStackParamList, 'HotelDefinitions'>;
}

type Banner = { kind: EventMessageKind; message: string };

interface HotelForm {
  hotelId: string;
  name: string;
  city: string;
  address: string;
  contact: string;
  notes: string;
}

interface HotelEditor {
  original: Hotel | null;
  form: HotelForm;
}

type HotelFormErrors = Partial<Record<keyof HotelForm | 'form', string>>;

const EMPTY_FORM: HotelForm = { hotelId: '', name: '', city: '', address: '', contact: '', notes: '' };

function toForm(hotel: Hotel): HotelForm {
  return {
    hotelId: hotel.hotelId,
    name: hotel.name ?? '',
    city: hotel.city ?? '',
    address: hotel.address ?? '',
    contact: hotel.contact ?? '',
    notes: hotel.notes ?? '',
  };
}

function sortHotels(hotels: Hotel[]): Hotel[] {
  return [...hotels].sort((a, b) => a.name.localeCompare(b.name) || a.hotelId.localeCompare(b.hotelId));
}

function validateHotelForm(form: HotelForm, isCreate: boolean): HotelFormErrors {
  const errors: HotelFormErrors = {};
  if (isCreate && !HOTEL_ID_PATTERN.test(form.hotelId.trim())) errors.hotelId = HOTEL_MESSAGES.HOTEL_ID_FORMAT;
  if (!form.name.trim()) errors.name = HOTEL_MESSAGES.HOTEL_NAME_REQUIRED;
  if (!form.city.trim()) errors.city = HOTEL_MESSAGES.CITY_REQUIRED;
  if (!form.address.trim()) errors.address = HOTEL_MESSAGES.ADDRESS_REQUIRED;
  return errors;
}

export default function HotelDefinitionsScreen({ navigation }: HotelDefinitionsScreenProps) {
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const { hasHome } = useVisibleModules();
  const tourId = tour?.tourId;

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [editor, setEditor] = useState<HotelEditor | null>(null);
  const [editorErrors, setEditorErrors] = useState<HotelFormErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  const actionsDisabled = isOffline;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadHotels = useCallback(async () => {
    if (!tourId || isOffline) {
      setIsLoading(false);
      return;
    }
    setBanner(null);
    try {
      const outcome = await listHotels(tourId);
      if (outcome.kind === 'error') {
        setBanner({ kind: outcome.error.kind, message: outcome.error.message });
        return;
      }
      setHotels(sortHotels(outcome.data));
    } catch (err) {
      logger.error(TAG, 'Loading hotels failed', err);
      setBanner({ kind: 'error', message: describeUnexpectedEventError(err) });
    } finally {
      setIsLoading(false);
    }
  }, [isOffline, tourId]);

  useFocusEffect(
    useCallback(() => {
      void loadHotels();
    }, [loadHotels]),
  );

  // ---- Hotel editor ------------------------------------------------------

  const openEditor = (hotel: Hotel | null) => {
    setEditor({ original: hotel, form: hotel ? toForm(hotel) : { ...EMPTY_FORM } });
    setEditorErrors({});
  };

  const updateForm = (patch: Partial<HotelForm>) => {
    setEditor((current) => (current ? { ...current, form: { ...current.form, ...patch } } : current));
  };

  const saveHotel = async () => {
    if (!editor || !tourId) return;
    const isCreate = !editor.original;
    const { form } = editor;
    const errors = validateHotelForm(form, isCreate);
    setEditorErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSaving(true);
    try {
      if (isCreate) {
        const contact = form.contact.trim();
        const notes = form.notes.trim();
        const outcome = await createHotel(tourId, {
          hotelId: form.hotelId.trim(),
          name: form.name.trim(),
          city: form.city.trim(),
          address: form.address.trim(),
          ...(contact ? { contact } : {}),
          ...(notes ? { notes } : {}),
        });
        if (outcome.kind === 'error') {
          if (outcome.error.code === 'HOTEL_ALREADY_EXISTS') setEditorErrors({ hotelId: outcome.error.message });
          else setEditorErrors({ form: outcome.error.message });
          return;
        }
        setHotels((current) => sortHotels([...current, outcome.data]));
        setEditor(null);
        setToast(`Hotel ${outcome.data.name} created.`);
        return;
      }

      const original = toForm(editor.original!);
      const body: UpdateHotelRequest = {};
      (['name', 'city', 'address', 'contact', 'notes'] as const).forEach((field) => {
        const value = form[field].trim();
        if (value !== original[field].trim()) body[field] = value;
      });
      if (Object.keys(body).length === 0) {
        setEditor(null);
        return;
      }
      const outcome = await updateHotel(tourId, editor.original!.hotelId, body);
      if (outcome.kind === 'error') {
        setEditorErrors({ form: outcome.error.message });
        if (outcome.error.code === 'HOTEL_NOT_FOUND') void loadHotels();
        return;
      }
      setHotels((current) => sortHotels(current.map((hotel) => (hotel.hotelId === outcome.data.hotelId ? outcome.data : hotel))));
      setEditor(null);
      setToast(`Hotel ${outcome.data.name} updated.`);
    } catch (err) {
      logger.error(TAG, 'Saving hotel failed', err);
      setEditorErrors({ form: describeUnexpectedEventError(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ---- Rendering ---------------------------------------------------------

  const renderField = (
    field: keyof HotelForm,
    label: string,
    options: { editable?: boolean; multiline?: boolean; placeholder?: string } = {},
  ) => {
    if (!editor) return null;
    const editable = options.editable ?? true;
    const error = editorErrors[field];
    return (
      <View style={styles.field}>
        <Text style={styles.label}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={field === 'hotelId' ? 'characters' : 'sentences'}
          editable={editable && !isSaving && !actionsDisabled}
          multiline={options.multiline}
          onChangeText={(value) => updateForm({ [field]: value })}
          placeholder={options.placeholder}
          placeholderTextColor={COLORS.textDisabled}
          style={[styles.input, options.multiline && styles.inputMultiline, error ? styles.inputError : null, !editable && styles.inputReadOnly]}
          value={editor.form[field]}
        />
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    );
  };

  const renderEditor = () => {
    if (!editor) return null;
    const isCreate = !editor.original;
    const disabled = isSaving || actionsDisabled;
    return (
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>{isCreate ? 'New hotel' : `Edit ${editor.original!.name}`}</Text>
        {editorErrors.form ? <StatusBanner kind="error" message={editorErrors.form} /> : null}
        {renderField('hotelId', 'Hotel ID', { editable: isCreate, placeholder: 'HTL-MDU-01' })}
        {renderField('name', 'Name')}
        {renderField('city', 'City')}
        {renderField('address', 'Address', { multiline: true })}
        {renderField('contact', 'Contact (optional)')}
        {renderField('notes', 'Notes (optional)', { multiline: true })}
        <View style={styles.panelActions}>
          <TouchableOpacity accessibilityRole="button" disabled={isSaving} onPress={() => setEditor(null)} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => void saveHotel()}
            style={[styles.primaryButton, disabled && styles.disabled]}
          >
            {isSaving ? <ActivityIndicator color={COLORS.white} size="small" /> : <Text style={styles.primaryButtonText}>{isCreate ? 'Create' : 'Save'}</Text>}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Hotel definitions"
        showTourChip
        onBack={hasHome ? () => navigation.dispatch(goHomeAction()) : undefined}
        backIcon="home"
        right={<HeaderIconButton icon="refresh" accessibilityLabel="Refresh" disabled={actionsDisabled} onPress={() => void loadHotels()} />}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!tourId ? <StatusBanner kind="info" message="No active tour is selected." /> : null}
        {isOffline ? <StatusBanner kind="warning" message={HOTEL_MESSAGES.OFFLINE} /> : null}
        {toast ? <StatusBanner kind="info" message={toast} onDismiss={() => setToast(null)} /> : null}
        {banner ? (
          <StatusBanner
            kind={banner.kind}
            message={banner.message}
            onDismiss={() => setBanner(null)}
            primaryAction={{ label: 'Retry', onPress: () => void loadHotels() }}
          />
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Hotels ({hotels.length})</Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={actionsDisabled || !tourId || Boolean(editor)}
            onPress={() => openEditor(null)}
            style={[styles.toolbarButton, (actionsDisabled || !tourId || Boolean(editor)) && styles.disabled]}
          >
            <MaterialIcons name="add" size={18} color={COLORS.primary} />
            <Text style={styles.toolbarButtonText}>New hotel</Text>
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <ActivityIndicator color={COLORS.primary} style={styles.loader} />
        ) : (
          <View style={styles.list}>
            {editor && !editor.original ? renderEditor() : null}
            {hotels.length === 0 && !isOffline && tourId ? <Text style={styles.empty}>{HOTEL_MESSAGES.NO_HOTELS}</Text> : null}
            {hotels.map((hotel) => {
              const isEditing = editor?.original?.hotelId === hotel.hotelId;
              const editDisabled = actionsDisabled || (Boolean(editor) && !isEditing);
              return (
                <View key={hotel.hotelId} style={[styles.hotelCard, isEditing && styles.hotelCardSelected]}>
                  <View style={styles.hotelInfo}>
                    <Text style={styles.hotelName}>{hotel.name}</Text>
                    <Text style={styles.metaText}>{hotel.city} · {hotel.hotelId}</Text>
                    {hotel.address ? <Text style={styles.metaText}>{hotel.address}</Text> : null}
                    {hotel.contact ? <Text style={styles.metaText}>{hotel.contact}</Text> : null}
                    {hotel.notes ? <Text style={styles.noteText}>{hotel.notes}</Text> : null}
                  </View>
                  <TouchableOpacity
                    accessibilityLabel={`Edit ${hotel.name}`}
                    accessibilityRole="button"
                    disabled={editDisabled}
                    onPress={() => (isEditing ? setEditor(null) : openEditor(hotel))}
                    style={[styles.iconButton, editDisabled && styles.disabled]}
                  >
                    <MaterialIcons name="edit" size={20} color={COLORS.primary} />
                  </TouchableOpacity>
                  {isEditing ? <View style={styles.inlineEditor}>{renderEditor()}</View> : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', gap: 10, maxWidth: 760, padding: 16, paddingBottom: 32, width: '100%' },
  loader: { marginVertical: 24 },
  list: { gap: 10 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sectionTitle: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  toolbarButton: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  toolbarButtonText: { color: COLORS.primary, fontSize: 14, fontWeight: '600' },
  empty: { color: COLORS.textSecondary, paddingVertical: 16, textAlign: 'center' },
  hotelCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 12,
  },
  hotelCardSelected: { borderColor: COLORS.primary, borderWidth: 2 },
  hotelInfo: { flex: 1, gap: 2, minWidth: 0 },
  hotelName: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
  metaText: { color: COLORS.textSecondary, fontSize: 12 },
  noteText: { color: COLORS.textSecondary, fontSize: 12, fontStyle: 'italic' },
  iconButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  inlineEditor: { marginTop: 10, width: '100%' },
  panel: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primary,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  panelTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 6 },
  panelActions: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end', marginTop: 12 },
  field: { marginTop: 8 },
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
  inputMultiline: { minHeight: 64, textAlignVertical: 'top' },
  inputError: { borderColor: COLORS.danger },
  inputReadOnly: { backgroundColor: COLORS.gray[100], color: COLORS.textSecondary },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
  secondaryButton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 14 },
  secondaryButtonText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 110,
    paddingHorizontal: 16,
  },
  primaryButtonText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
