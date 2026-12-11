/**
 * TourPicker — choose the tour context and how it is remembered at the next
 * sign-in. Shared by the forced selection after sign-in (TourSelectionScreen)
 * and "Change tour" in the account menus (ChangeTourScreen).
 *
 * Tour managers (ADMINISTRATOR / SUPER_USER) see ACTIVE and OPEN tours, and a
 * "Show all tours" toggle adding PLANNING and COMPLETED ones. The backend
 * returns PLANNING tours to Administrators only; cancelled tours are never
 * listed.
 *
 * See docs/design/tour-setup.md § Tour context.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import { Tour, TourStatus } from '../../types/models';
import { listTours } from '../../services/api/tourApi';
import { loadOpenTours } from '../../services/offline/offlineDataService';
import { isNetworkError } from '../../services/api/apiClient';
import type { TourPreference } from '../../services/config/tourPreferenceService';
import type { TourRememberChoice } from '../../context/TourContext';
import { isPreparationTour, isSelectableTour, isTourReadOnly } from '../../utils/tourSelection';
import { logger } from '../../utils/logger';

const TAG = 'TourPicker';

const STATUS_ORDER: Record<string, number> = {
  [TourStatus.ACTIVE]: 0,
  [TourStatus.OPEN]: 1,
  [TourStatus.PLANNING]: 2,
  [TourStatus.COMPLETED]: 3,
};

function sortTours(tours: Tour[]): Tour[] {
  return [...tours].sort((a, b) =>
    (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
    || (b.startDate ?? '').localeCompare(a.startDate ?? '')
    || a.name.localeCompare(b.name));
}

function formatStatus(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export interface TourPickerProps {
  /** Active tours (always listed) */
  activeTours: Tour[];
  /** The current tour context, preselected */
  currentTour: Tour | null;
  preference: TourPreference;
  /** Tour managers also see OPEN tours and may list PLANNING / COMPLETED ones */
  canViewAllTours: boolean;
  confirmLabel: string;
  /** Safe-area bottom inset for the confirm bar */
  bottomInset?: number;
  onConfirm: (tour: Tour, remember: TourRememberChoice) => Promise<void> | void;
}

interface RememberOption {
  value: TourRememberChoice;
  label: string;
  hint: string;
}

export default function TourPicker({
  activeTours,
  currentTour,
  preference,
  canViewAllTours,
  confirmLabel,
  bottomInset = 0,
  onConfirm,
}: TourPickerProps) {
  const currentTourId = currentTour?.tourId ?? null;
  const [openTours, setOpenTours] = useState<Tour[]>([]);
  const [isLoadingOpen, setIsLoadingOpen] = useState(canViewAllTours);
  const [showAll, setShowAll] = useState(false);
  const [allTours, setAllTours] = useState<Tour[] | null>(null);
  const [isLoadingAll, setIsLoadingAll] = useState(false);
  const [loadAllError, setLoadAllError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedTourId, setSelectedTourId] = useState<string | null>(() => {
    const ids = activeTours.map((tour) => tour.tourId);
    if (currentTourId) return currentTourId;
    if (preference.tourId && ids.includes(preference.tourId)) return preference.tourId;
    return ids.length === 1 ? ids[0] : null;
  });
  const [remember, setRemember] = useState<TourRememberChoice>(
    preference.mode === 'DEFAULT' ? 'KEEP_DEFAULT' : preference.mode,
  );

  useEffect(() => {
    if (!canViewAllTours) return undefined;
    let isMounted = true;
    void loadOpenTours().then((tours) => {
      if (!isMounted) return;
      setOpenTours(tours);
      setIsLoadingOpen(false);
    });
    return () => {
      isMounted = false;
    };
  }, [canViewAllTours]);

  // A current OPEN tour stays listed even when the OPEN list cannot be loaded.
  const defaultTours = useMemo(() => {
    const current = currentTour?.status === TourStatus.OPEN ? [currentTour] : [];
    return [...current, ...activeTours, ...openTours];
  }, [currentTour, activeTours, openTours]);

  const listedTours = useMemo(() => {
    const extra = showAll && allTours ? allTours.filter(isSelectableTour) : [];
    const byId = new Map<string, Tour>();
    for (const tour of [...defaultTours, ...extra]) byId.set(tour.tourId, tour);
    return sortTours([...byId.values()]);
  }, [showAll, allTours, defaultTours]);

  const knownTours = useMemo(() => [...defaultTours, ...(allTours ?? [])], [defaultTours, allTours]);
  const selectedTour = listedTours.find((tour) => tour.tourId === selectedTourId)
    ?? knownTours.find((tour) => tour.tourId === selectedTourId)
    ?? null;

  const defaultTourId = preference.mode === 'DEFAULT' ? preference.tourId : null;
  const canKeepDefault = Boolean(defaultTourId && selectedTourId && selectedTourId !== defaultTourId);
  const effectiveRemember: TourRememberChoice =
    remember === 'KEEP_DEFAULT' && !canKeepDefault ? 'DEFAULT' : remember;
  const defaultTourName = knownTours.find((tour) => tour.tourId === defaultTourId)?.name ?? defaultTourId;

  const rememberOptions: RememberOption[] = [
    { value: 'ASK', label: 'Ask me every time', hint: 'Choose a tour at every sign-in.' },
    { value: 'LAST', label: 'Remember my last choice', hint: 'Use the tour you picked most recently.' },
    { value: 'DEFAULT', label: 'Make this my default tour', hint: 'Always start with this tour.' },
  ];
  if (canKeepDefault) {
    rememberOptions.push({
      value: 'KEEP_DEFAULT',
      label: `Keep ${defaultTourName} as default`,
      hint: 'Switch for this session only.',
    });
  }

  const toggleShowAll = async (value: boolean) => {
    setShowAll(value);
    if (!value || allTours) return;
    setIsLoadingAll(true);
    setLoadAllError(null);
    try {
      setAllTours(await listTours());
    } catch (error) {
      logger.warn(TAG, 'Unable to list all tours', error);
      setLoadAllError(isNetworkError(error)
        ? 'All tours can be listed only when online.'
        : 'Unable to load the tour list. Please try again.');
      setShowAll(false);
    } finally {
      setIsLoadingAll(false);
    }
  };

  const confirm = async () => {
    if (!selectedTour) return;
    setIsSubmitting(true);
    try {
      await onConfirm(selectedTour, effectiveRemember);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {canViewAllTours && (
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Show all tours</Text>
            {isLoadingAll && <ActivityIndicator size="small" color={COLORS.primary} />}
            <Switch
              value={showAll}
              onValueChange={(value) => void toggleShowAll(value)}
              disabled={isLoadingAll}
              accessibilityLabel="Show all tours"
            />
          </View>
        )}
        {loadAllError && <Text style={styles.errorText}>{loadAllError}</Text>}

        {isLoadingOpen && <ActivityIndicator size="small" color={COLORS.primary} />}

        {listedTours.length === 0 && !isLoadingOpen && (
          <Text style={styles.emptyText}>
            {canViewAllTours ? 'No active or open tours. Turn on "Show all tours" to pick another tour.' : 'No active tours.'}
          </Text>
        )}

        {listedTours.map((tour) => {
          const isSelected = tour.tourId === selectedTourId;
          const isCurrent = tour.tourId === currentTourId;
          return (
            <TouchableOpacity
              key={tour.tourId}
              style={[styles.tourRow, isSelected && styles.tourRowSelected]}
              onPress={() => setSelectedTourId(tour.tourId)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${tour.name}, ${formatStatus(tour.status)}`}
            >
              <MaterialIcons
                name={isSelected ? 'radio-button-checked' : 'radio-button-unchecked'}
                size={22}
                color={isSelected ? COLORS.primary : COLORS.gray[400]}
              />
              <View style={styles.tourText}>
                <Text style={styles.tourName}>{tour.name}</Text>
                <Text style={styles.tourMeta}>
                  {tour.tourId} · {tour.startDate} – {tour.endDate}
                </Text>
              </View>
              <View style={styles.badges}>
                {isCurrent && <Text style={[styles.badge, styles.badgeCurrent]}>Current</Text>}
                {tour.tourId === defaultTourId && <Text style={[styles.badge, styles.badgeDefault]}>Default</Text>}
                {tour.status !== TourStatus.ACTIVE && (
                  <Text style={[styles.badge, styles.badgeStatus]}>{formatStatus(tour.status)}</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}

        {selectedTour && isTourReadOnly(selectedTour) && (
          <View style={styles.readOnlyNote}>
            <MaterialIcons name="lock-outline" size={16} color={COLORS.warning} />
            <Text style={styles.readOnlyText}>
              {formatStatus(selectedTour.status)} tours are read-only: you can view data but not make changes.
            </Text>
          </View>
        )}

        {selectedTour && isPreparationTour(selectedTour) && (
          <View style={styles.readOnlyNote}>
            <MaterialIcons name="info-outline" size={16} color={COLORS.warning} />
            <Text style={styles.readOnlyText}>
              Check-ins and ride-day actions are available once the tour is active.
            </Text>
          </View>
        )}

        <Text style={styles.sectionTitle}>At next sign-in</Text>
        {rememberOptions.map((option) => {
          const isSelected = option.value === effectiveRemember;
          return (
            <TouchableOpacity
              key={option.value}
              style={styles.optionRow}
              onPress={() => setRemember(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={option.label}
            >
              <MaterialIcons
                name={isSelected ? 'radio-button-checked' : 'radio-button-unchecked'}
                size={20}
                color={isSelected ? COLORS.primary : COLORS.gray[400]}
              />
              <View style={styles.tourText}>
                <Text style={styles.optionLabel}>{option.label}</Text>
                <Text style={styles.tourMeta}>{option.hint}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 16 + bottomInset }]}>
        <TouchableOpacity
          style={[styles.confirmButton, (!selectedTour || isSubmitting) && styles.confirmButtonDisabled]}
          onPress={() => void confirm()}
          disabled={!selectedTour || isSubmitting}
          accessibilityRole="button"
          accessibilityLabel={confirmLabel}
        >
          {isSubmitting
            ? <ActivityIndicator size="small" color={COLORS.white} />
            : <Text style={styles.confirmText}>{confirmLabel}</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 8,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  toggleLabel: {
    fontSize: 14,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  errorText: {
    fontSize: 13,
    color: COLORS.danger,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginVertical: 16,
  },
  tourRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  tourRowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary + '0D',
  },
  tourText: {
    flex: 1,
    minWidth: 0,
  },
  tourName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  tourMeta: {
    marginTop: 2,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  badges: {
    alignItems: 'flex-end',
    gap: 4,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeCurrent: {
    color: COLORS.primary,
    backgroundColor: COLORS.primary + '1A',
  },
  badgeDefault: {
    color: COLORS.success,
    backgroundColor: COLORS.success + '1A',
  },
  badgeStatus: {
    color: COLORS.warning,
    backgroundColor: COLORS.warning + '1A',
  },
  readOnlyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 8,
    backgroundColor: COLORS.warning + '14',
  },
  readOnlyText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  sectionTitle: {
    marginTop: 16,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  confirmButton: {
    height: 48,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  confirmButtonDisabled: {
    opacity: 0.5,
  },
  confirmText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.white,
  },
});
