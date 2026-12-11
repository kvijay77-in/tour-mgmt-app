/**
 * Home hub — group-aware landing screen listing the modules the user can
 * reach (see src/navigation/modules.ts). A user with exactly one module is
 * sent straight to it.
 *
 * See docs/SolutionDesign.md § Navigation Structure.
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Modal,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { COLORS } from '../../constants/colors';
import { DESKTOP_MIN_WIDTH } from '../../constants/layout';
import { useAuth } from '../../context/AuthContext';
import { useSyncStatus } from '../../context/SyncStatusContext';
import { useOffline } from '../../context/OfflineContext';
import OfflineBanner from '../../components/common/OfflineBanner';
import NotificationBell from '../../components/common/NotificationBell';
import TourChip from '../../components/tour/TourChip';
import { canUseAdvancedSettings, canViewAllTours } from '../../utils/permissions';
import { useTour } from '../../context/TourContext';
import { loadOrgConfig } from '../../services/config/orgConfigService';
import { AppStackParamList } from '../../types/navigation';
import { logger } from '../../utils/logger';
import {
  VisibleModuleEntry,
  navigateToModuleAction,
  resetToModuleAction,
  useVisibleModules,
} from '../../navigation/modules';
import { HEADER_PADDING_BOTTOM, HEADER_TITLE_SIZE, useHeaderTopPadding } from '../../components/common/headerMetrics';

const TAG = 'HomeScreen';

/** Compact launcher grid: 3 tiles a row on phones, 4 on wide phones/tablets. */
const CONTENT_PADDING = 16;
const TILE_GAP = 8;
const WIDE_PHONE_MIN_WIDTH = 560;
const DESKTOP_TILE_WIDTH = 150;

function getMobileTileWidth(screenWidth: number): number {
  const columns = screenWidth >= WIDE_PHONE_MIN_WIDTH ? 4 : 3;
  return Math.floor((screenWidth - CONTENT_PADDING * 2 - TILE_GAP * (columns - 1)) / columns);
}

interface EntryGroup {
  key: string;
  label?: string;
  entries: VisibleModuleEntry[];
}

function groupEntries(entries: VisibleModuleEntry[]): EntryGroup[] {
  const groups: EntryGroup[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.label === entry.group) {
      last.entries.push(entry);
    } else {
      groups.push({ key: entry.id, label: entry.group, entries: [entry] });
    }
  }
  return groups;
}

export default function HomeScreen() {
  const headerTop = useHeaderTopPadding();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, displayName } = useAuth();
  const { requestLogout, pendingCount, failedCount } = useSyncStatus();
  const { isOfflineSupported } = useOffline();
  const unsentCount = pendingCount + failedCount;
  const { tour, isReadOnly, canChangeTour } = useTour();
  const needsTourPrompt = !tour && canViewAllTours(user?.userRole);
  const { sections, entries } = useVisibleModules();
  const [orgName, setOrgName] = useState<string | null>(null);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const tileWidth = isDesktop ? DESKTOP_TILE_WIDTH : getMobileTileWidth(width);
  const singleEntry = entries.length === 1 ? entries[0] : null;

  useEffect(() => {
    if (singleEntry && !singleEntry.disabled) {
      navigation.dispatch(resetToModuleAction(singleEntry.target));
    }
  }, [navigation, singleEntry]);

  useEffect(() => {
    let active = true;
    loadOrgConfig()
      .then((config) => {
        if (active) setOrgName(config?.orgName ?? null);
      })
      .catch((err) => logger.warn(TAG, 'Unable to load org config', err));
    return () => {
      active = false;
    };
  }, []);

  if (singleEntry && !singleEntry.disabled) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  const openEntry = (entry: VisibleModuleEntry) => {
    navigation.dispatch(navigateToModuleAction(entry.target));
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerTop }]}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>{orgName ?? 'Tour Management'}</Text>
          <TourChip light style={styles.tourChip} />
        </View>
        <NotificationBell light style={styles.notificationButton} />
        <TouchableOpacity
          style={styles.accountButton}
          onPress={() => setIsAccountMenuOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={unsentCount > 0 ? `Open account menu, ${unsentCount} unsent` : 'Open account menu'}
        >
          <MaterialIcons name="account-circle" size={28} color={COLORS.white} />
          {unsentCount > 0 && <View style={[styles.badgeDot, failedCount > 0 && styles.badgeDotFailed]} />}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        {isOfflineSupported && <OfflineBanner />}

        {isReadOnly && tour && (
          <View style={styles.readOnlyBanner}>
            <MaterialIcons name="lock-outline" size={16} color={COLORS.warning} />
            <Text style={styles.readOnlyText}>
              {tour.name} is {tour.status.toLowerCase()}. You can view its data, but changes are not allowed.
            </Text>
          </View>
        )}

        {needsTourPrompt && (
          <View style={styles.readOnlyBanner}>
            <MaterialIcons name="info-outline" size={16} color={COLORS.warning} />
            <Text style={styles.readOnlyText}>
              No tour is active. Choose a tour to work on its applications and plans.
            </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('ChangeTour')}
              accessibilityRole="button"
              accessibilityLabel="Choose tour"
            >
              <Text style={styles.chooseTourText}>Choose tour</Text>
            </TouchableOpacity>
          </View>
        )}

        {sections.length === 0 && (
          <Text style={styles.emptyText}>No modules are available for your role.</Text>
        )}

        {sections.map((section) => (
          <View key={section.id} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {groupEntries(section.entries).map((group) => (
              <View key={group.key}>
                {group.label && <Text style={styles.groupLabel}>{group.label}</Text>}
                <View style={styles.tileGrid}>
                  {group.entries.map((entry) => (
                    <TouchableOpacity
                      key={entry.id}
                      style={[styles.tile, { width: tileWidth }, entry.disabled && styles.tileDisabled]}
                      onPress={() => openEntry(entry)}
                      disabled={entry.disabled}
                      accessibilityRole="button"
                      accessibilityLabel={entry.title}
                      accessibilityState={{ disabled: entry.disabled }}
                    >
                      <MaterialIcons name={entry.icon} size={24} color={COLORS.primary} />
                      <Text style={styles.tileText} numberOfLines={2}>{entry.title}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>

      <Modal
        visible={isAccountMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAccountMenuOpen(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setIsAccountMenuOpen(false)}>
          <View style={[styles.accountCard, { marginTop: Math.max(insets.top, 12) + 48 }]}>
            <View style={styles.accountInfo}>
              <Text style={styles.accountName}>{displayName}</Text>
              <Text style={styles.accountMeta}>{user?.userRole}</Text>
              {orgName && <Text style={styles.accountMeta}>Organisation: {orgName}</Text>}
              {tour && <Text style={styles.accountMeta}>Tour: {tour.name} ({tour.tourId})</Text>}
              {tour && <Text style={styles.accountMeta}>{tour.startDate} – {tour.endDate}</Text>}
            </View>
            {canChangeTour && (
              <TouchableOpacity
                style={styles.accountItem}
                onPress={() => {
                  setIsAccountMenuOpen(false);
                  navigation.navigate('ChangeTour');
                }}
              >
                <MaterialIcons name="swap-horiz" size={18} color={COLORS.textPrimary} />
                <Text style={styles.accountItemText}>Change tour</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.accountItem}
              onPress={() => {
                setIsAccountMenuOpen(false);
                navigation.navigate('ChangePassword');
              }}
            >
              <MaterialIcons name="lock-reset" size={18} color={COLORS.textPrimary} />
              <Text style={styles.accountItemText}>Change password</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.accountItem}
              onPress={() => {
                setIsAccountMenuOpen(false);
                navigation.navigate('SyncStatus');
              }}
            >
              <MaterialIcons name="sync" size={18} color={COLORS.textPrimary} />
              <Text style={styles.accountItemText}>
                {unsentCount > 0 ? `Sync status (${unsentCount} unsent)` : 'Sync status'}
              </Text>
            </TouchableOpacity>
            {canUseAdvancedSettings(user?.userRole) && (
              <TouchableOpacity
                style={styles.accountItem}
                onPress={() => {
                  setIsAccountMenuOpen(false);
                  navigation.navigate('AdvancedSettings');
                }}
              >
                <MaterialIcons name="tune" size={18} color={COLORS.textPrimary} />
                <Text style={styles.accountItemText}>Advanced settings</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.accountItem}
              onPress={() => {
                setIsAccountMenuOpen(false);
                requestLogout();
              }}
            >
              <MaterialIcons name="logout" size={18} color={COLORS.textPrimary} />
              <Text style={styles.accountItemText}>Logout</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: HEADER_PADDING_BOTTOM,
    backgroundColor: COLORS.primary,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: HEADER_TITLE_SIZE,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  tourChip: {
    marginTop: 2,
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    marginBottom: 16,
    borderRadius: 8,
    backgroundColor: COLORS.warning + '14',
    borderWidth: 1,
    borderColor: COLORS.warning + '55',
  },
  chooseTourText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  readOnlyText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  accountButton: {
    padding: 4,
    marginLeft: 4,
  },
  notificationButton: {
    marginRight: 4,
  },
  content: {
    paddingHorizontal: CONTENT_PADDING,
    paddingTop: 12,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 24,
  },
  section: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  groupLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 4,
    marginBottom: 6,
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TILE_GAP,
  },
  tile: {
    minHeight: 68,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 6,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tileDisabled: {
    opacity: 0.45,
  },
  badgeDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.warning,
    borderWidth: 1,
    borderColor: COLORS.white,
  },
  badgeDotFailed: {
    backgroundColor: COLORS.danger,
  },
  tileText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
  },
  accountCard: {
    width: 280,
    maxWidth: '100%',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    paddingVertical: 8,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  accountInfo: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    gap: 2,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  accountMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  accountItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  accountItemText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
});
