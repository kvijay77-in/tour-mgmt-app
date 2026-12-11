/**
 * CheckInScreen — QR-code-based rider check-in (Check-In tab).
 *
 * Single-screen, 3-section layout:
 * 1. Top: compact check-in type selector + QR scanner (mounts only while focused) + manual Rider ID entry.
 * 2. Middle: auto check-in toggle + scanned rider confirmation card + Confirm/Re-scan.
 * 3. Bottom: rolling log of the last 5 check-ins done on this device this session.
 *
 * Offline (or when the server cannot be reached) check-ins are validated
 * against the device cache, saved on the device and sent later by the
 * outbound sync engine (services/sync/checkInSync.ts). Start-stage overrides
 * need a connection. Web is always online: check-ins go straight to the API
 * and nothing is saved on the device.
 *
 * See docs/Requirements.md § Check-In and docs/SolutionDesign.md § Check-In Flow.
 */

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  Switch,
  Alert,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTour } from '../../context/TourContext';
import { useRideSession } from '../../context/RideSessionContext';
import { useOffline } from '../../context/OfflineContext';
import { createInteractiveCheckIn, overrideInteractiveCheckIn } from '../../services/api/checkInApi';
import { isNetworkError } from '../../services/api/apiClient';
import { getRiderById } from '../../services/api/riderApi';
import { getRiderById as getCachedRiderById } from '../../services/database/riderStore';
import { getCheckInsByRider } from '../../services/database/checkInStore';
import { captureCheckInLocally, flushQueuedCheckIns } from '../../services/sync/checkInSync';
import { rideDayBlockedMessage } from '../../services/api/tourWriteGuard';
import { OFFLINE_CACHE_ENABLED } from '../../services/offline/offlineDataService';
import { evaluateCheckInAgainstHistory } from '../../utils/checkInValidation';
import { publishDashboardCheckInEvent } from '../../services/dashboard/dashboardEvents';
import { COLORS, QR_SCANNER_COLORS } from '../../constants/colors';
import { CheckIn, CheckInMethod, Permission, RideStatus, Stage, StageType, TourRiderStatus } from '../../types/models';
import { CheckInRequest } from '../../types/api';
import { getPitStopStageNumbersFromRoles, hasPermission, isPitStopUserRole } from '../../utils/permissions';
import { logger } from '../../utils/logger';
import { loadPitStopContextStageNumber } from '../../services/config/pitStopContextService';
import { loadRecentCheckIns, saveRecentCheckIns } from '../../services/config/recentCheckInsService';
import { playSuccess, playFailure, playScanTick } from '../../services/feedback/feedbackService';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { resolveScannedRiderId } from '../../services/idcode/idCodeService';

const monospaceFont = Platform.select({ ios: 'Courier', android: 'monospace', default: 'Courier' }) ?? 'monospace';

const TAG = 'CheckInScreen';
const RECENT_CHECKINS_LIMIT = 5;
const ALLOWED_TOUR_RIDER_STATUSES = new Set<string>([TourRiderStatus.REGISTERED, TourRiderStatus.ACTIVE]);
const CONNECTION_REQUIRED_MESSAGE = 'Check-in needs a connection to the server. Check your connection and try again.';

type CheckInType = 'regular' | 'not_riding' | 'quit_riding' | 'float';
type StatusKind = 'error' | 'info' | 'warning';

interface StatusAction {
  label: string;
  onPress: () => void;
}

interface StatusMessage {
  kind: StatusKind;
  text: string;
  primaryAction?: StatusAction;
  secondaryAction?: StatusAction;
}

interface RecentCheckInEntry {
  riderId: string;
  riderName: string;
  ts: number;
  stage: string;
}

function getConflictMessage(error: unknown): string | null {
  const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
    ? (error as { statusCode?: unknown }).statusCode
    : undefined;
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
      ? (error as { message: string }).message
      : '';
  const normalized = message.toLowerCase();
  const isConflictLikeStatus = statusCode === 400 || statusCode === 409 || statusCode === 422;
  const hasConflictLikeMessage =
    normalized.includes('duplicate') ||
    normalized.includes('already checked') ||
    normalized.includes('already exists') ||
    normalized.includes('already in') ||
    normalized.includes('already recorded') ||
    normalized.includes('checked in at') ||
    normalized.includes('not riding') ||
    normalized.includes('quit riding');

  if (!isConflictLikeStatus && !hasConflictLikeMessage) {
    return null;
  }

  return message || 'The check-in request was blocked because the rider already has an existing check-in.';
}

export default function CheckInScreen() {
  const { user } = useAuth();
  const { tour } = useTour();
  const { isOffline } = useOffline();
  const { getRiderDisplayName } = useNameDirectory();
  /** Capture locally instead of calling the API (offline, or signed in offline) */
  const captureOffline = isOffline || Boolean(user?.isOfflineSession);
  const [permission, requestPermission] = useCameraPermissions();
  const {
    currentRide: activeRide,
    isHistorical,
    selectedStageNumber,
    setSelectedStage: setContextSelectedStage,
    autoCheckIn,
    toggleAutoCheckIn,
    scanPauseSeconds,
    setCheckIns,
    checkIns,
  } = useRideSession();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const bottomInsetPadding = Math.max(insets.bottom, 12);

  const [checkInType, setCheckInType] = useState<CheckInType | null>('regular');
  const [selectedFloatNo, setSelectedFloatNo] = useState<number | null>(null);
  const [selectedStage, setSelectedStage] = useState<Stage | null>(null);
  const [scannedRiderId, setScannedRiderId] = useState<string>('');
  const [pendingMethod, setPendingMethod] = useState<CheckInMethod>(CheckInMethod.QR_SCAN);
  const [manualRiderId, setManualRiderId] = useState<string>('');
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(null);
  const [recentCheckIns, setRecentCheckIns] = useState<RecentCheckInEntry[]>([]);
  const [recentCheckInsLoadedForUserId, setRecentCheckInsLoadedForUserId] = useState<string | null>(null);
  const [managedPitStopStageNumber, setManagedPitStopStageNumber] = useState<number | null>(null);
  const processingRef = useRef(false);
  const scanCooldownUntilRef = useRef(0);
  const scanCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoStartAppliedRef = useRef(false);
  const currentUserStorageKey = user?.username ?? user?.userId ?? null;
  const legacyUserStorageKey = user?.username && user?.userId && user.username !== user.userId ? user.userId : null;

  // Load persisted recent check-ins for the signed-in user
  useEffect(() => {
    let mounted = true;

    setRecentCheckIns([]);
    setRecentCheckInsLoadedForUserId(null);

    if (!currentUserStorageKey) {
      setRecentCheckIns([]);
      return () => { mounted = false; };
    }

    (async () => {
      try {
        let persisted = await loadRecentCheckIns(currentUserStorageKey);
        if (persisted.length === 0 && legacyUserStorageKey) {
          persisted = await loadRecentCheckIns(legacyUserStorageKey);
        }
        if (!mounted) return;
        setRecentCheckIns(
          persisted
            .slice(0, RECENT_CHECKINS_LIMIT)
            .map((entry) => ({
              riderId: entry.riderId,
              riderName: entry.riderName ?? 'Unknown',
              ts: entry.ts,
              stage: entry.stage,
            })),
        );
        if (persisted.length > 0) {
          void saveRecentCheckIns(currentUserStorageKey, persisted);
        }
      } catch {
        // ignore persistence errors
      } finally {
        if (mounted) {
          setRecentCheckInsLoadedForUserId(currentUserStorageKey);
        }
      }
    })();
    return () => { mounted = false; };
  }, [currentUserStorageKey, legacyUserStorageKey]);

  // Persist recent check-ins whenever they change for the current user
  useEffect(() => {
    if (!currentUserStorageKey) return;
    if (recentCheckInsLoadedForUserId !== currentUserStorageKey) return;
    void saveRecentCheckIns(currentUserStorageKey, recentCheckIns);
  }, [currentUserStorageKey, recentCheckIns, recentCheckInsLoadedForUserId]);

  useEffect(() => {
    return () => {
      if (scanCooldownTimerRef.current) {
        clearTimeout(scanCooldownTimerRef.current);
        scanCooldownTimerRef.current = null;
      }
    };
  }, []);

  // Determine available check-in types based on role
  const canCheckInRegular = user ? hasPermission(user.userRole, Permission.CHECKIN_RIDER) : false;
  const canCheckInNR = user ? hasPermission(user.userRole, Permission.CHECKIN_NOT_RIDING) : false;
  const canCheckInQR = user ? hasPermission(user.userRole, Permission.CHECKIN_QUIT_RIDING) : false;
  const canManualCheckIn = user ? hasPermission(user.userRole, Permission.MANUAL_CHECKIN) : false;

  const isPitStopPrimaryRole = user ? isPitStopUserRole(user.userRole) : false;
  const pitStopRoleStageNumbers = useMemo(() => getPitStopStageNumbersFromRoles(user?.userRoles ?? []), [user?.userRoles]);

  // Load the persisted pit-stop context stage (set via the Dashboard menu) for this user.
  useEffect(() => {
    let mounted = true;
    if (!isPitStopPrimaryRole) {
      setManagedPitStopStageNumber(null);
      return undefined;
    }
    (async () => {
      const stageNumber = await loadPitStopContextStageNumber();
      if (mounted) setManagedPitStopStageNumber(stageNumber);
    })();
    return () => { mounted = false; };
  }, [isPitStopPrimaryRole]);

  const allowedRegularStageNumbers = useMemo(() => {
    if (!isPitStopPrimaryRole || !activeRide) return [] as number[];

    const ridePitStopStages = activeRide.stages
      .filter((s) => s.type === StageType.PIT_STOP)
      .map((s) => s.stageNumber);

    const roleAllowedStages = ridePitStopStages.filter((n) => pitStopRoleStageNumbers.includes(n));
    if (managedPitStopStageNumber !== null && roleAllowedStages.includes(managedPitStopStageNumber)) {
      return [managedPitStopStageNumber];
    }
    return roleAllowedStages;
  }, [isPitStopPrimaryRole, activeRide, pitStopRoleStageNumbers, managedPitStopStageNumber]);

  const hasSingleRegularPitStopStage = isPitStopPrimaryRole && allowedRegularStageNumbers.length === 1;

  // Auto-select Start stage for Start-only special check-ins.
  useEffect(() => {
    if ((checkInType === 'not_riding' || checkInType === 'float') && activeRide) {
      const startStage = activeRide.stages.find((s) => s.type === StageType.START);
      if (startStage) setSelectedStage(startStage);
    }
  }, [checkInType, activeRide]);

  // Sync local selectedStage from RideSession context selection (stageNumber)
  useEffect(() => {
    if (!activeRide) return;
    if (checkInType !== 'regular') return;
    if (selectedStageNumber == null) {
      setSelectedStage(null);
      return;
    }
    const stage = activeRide.stages.find((s) => s.stageNumber === selectedStageNumber);
    setSelectedStage(stage ?? null);
  }, [selectedStageNumber, activeRide, checkInType]);

  const scannedRiderDisplay = useMemo(
    () => (scannedRiderId ? getRiderDisplayName(scannedRiderId) : { name: '', isAnomaly: false }),
    [scannedRiderId, getRiderDisplayName],
  );

  // For PS_n users, default-select their managed pit-stop stage once a ride is active.
  useEffect(() => {
    if (!isFocused || !isPitStopPrimaryRole || managedPitStopStageNumber === null) return;
    if (!allowedRegularStageNumbers.includes(managedPitStopStageNumber)) return;
    if (selectedStageNumber == null) {
      setContextSelectedStage(managedPitStopStageNumber);
    }
  }, [isFocused, isPitStopPrimaryRole, managedPitStopStageNumber, allowedRegularStageNumbers, selectedStageNumber, setContextSelectedStage]);

  // Fast path for pit-stop users with only one allowed regular stage.
  useEffect(() => {
    if (autoStartAppliedRef.current) return;
    if (checkInType !== 'regular' || !hasSingleRegularPitStopStage || !activeRide) return;

    const stage = activeRide.stages.find(
      (s) => s.stageNumber === allowedRegularStageNumbers[0] && s.type === StageType.PIT_STOP,
    );
    if (!stage) return;

    setContextSelectedStage(stage.stageNumber);
    autoStartAppliedRef.current = true;
  }, [checkInType, hasSingleRegularPitStopStage, activeRide, allowedRegularStageNumbers, setContextSelectedStage]);

  const getValidationMessage = useCallback((type: CheckInType | null, stage: Stage | null): string | null => {
    if (!type) {
      return 'Select a check-in type to enable QR scanner.';
    }

    if (type === 'not_riding') {
      if (!activeRide || activeRide.status !== RideStatus.OPEN) {
        return `Not Riding check-ins are allowed only when today's ride status is OPEN. Current status: ${activeRide?.status ?? 'unknown'}.`;
      }
      return null;
    }

    if (type === 'float') {
      if (!activeRide || activeRide.status !== RideStatus.OPEN) {
        return `Float check-ins are allowed only when today's ride status is OPEN. Current status: ${activeRide?.status ?? 'unknown'}.`;
      }
      if ((activeRide.floats?.length ?? 0) > 1 && selectedFloatNo == null) {
        return 'Select a Float option to enable QR scanner.';
      }
      return null;
    }

    if (type === 'quit_riding') {
      if (!activeRide || activeRide.status !== RideStatus.STARTED) {
        return `Quit Riding check-ins are allowed only when today's ride status is STARTED. Current status: ${activeRide?.status ?? 'unknown'}.`;
      }
      return null;
    }

    if (!stage) {
      return 'Select a stage from the Dashboard header to enable check-in.';
    }

    if (isPitStopPrimaryRole) {
      if (stage.type !== StageType.PIT_STOP) {
        return 'Your role allows regular check-in only at an assigned Pit Stop stage.';
      }
      if (!allowedRegularStageNumbers.includes(stage.stageNumber)) {
        return 'Selected stage is not permitted for your pit-stop role mapping.';
      }
    }

    if (stage.type === StageType.START && (!activeRide || activeRide.status !== RideStatus.OPEN)) {
      return `Start stage check-ins are allowed only when today's ride status is OPEN. Current status: ${activeRide?.status ?? 'unknown'}.`;
    }

    if (stage.type !== StageType.START && (!activeRide || activeRide.status !== RideStatus.STARTED)) {
      return `This check-in type is allowed only when today's ride status is STARTED. Current status: ${activeRide?.status ?? 'unknown'}.`;
    }

    return null;
  }, [activeRide, isPitStopPrimaryRole, allowedRegularStageNumbers, selectedFloatNo]);

  const stageValidationMessage = activeRide ? getValidationMessage(checkInType, selectedStage) : null;

  const dismissStatusMessage = useCallback(() => {
    setStatusMessage(null);
  }, []);

  const resetPendingEntry = () => {
    setScannedRiderId('');
    setManualRiderId('');
    setShowManualEntry(false);
    setStatusMessage(null);
    setSelectedFloatNo(null);
    processingRef.current = false;
  };

  const acknowledgeStatusAndReadyForNextScan = useCallback(() => {
    resetPendingEntry();
  }, []);

  const handleSelectType = (type: CheckInType, enabled: boolean, floatNo?: number) => {
    if (!enabled) {
      const reason = type === 'not_riding'
        ? `Not Riding check-ins are allowed only when today's ride status is OPEN. Current status: ${activeRide?.status ?? 'unknown'}.`
        : type === 'float'
          ? `Float check-ins are allowed only when today's ride status is OPEN. Current status: ${activeRide?.status ?? 'unknown'}.`
          : `Quit Riding check-ins are allowed only when today's ride status is STARTED. Current status: ${activeRide?.status ?? 'unknown'}.`;
      showStatusMessage({
        kind: 'warning',
        text: reason,
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      return;
    }

    // Toggle-off behavior: tapping the same active type disables scanner until a type is selected again.
    if (checkInType === type && (type !== 'float' || selectedFloatNo === (floatNo ?? null))) {
      setCheckInType(null);
      resetPendingEntry();
      return;
    }

    setCheckInType(type);
    setSelectedFloatNo(type === 'float' ? (floatNo ?? null) : null);
    setScannedRiderId('');
    setManualRiderId('');
    setShowManualEntry(false);
    setStatusMessage(null);
    processingRef.current = false;
    if (type === 'quit_riding') {
      setSelectedStage(null);
    }
  };

  // -----------------------------------------------------------------------
  // Submit
  // -----------------------------------------------------------------------

  const showStatusMessage = useCallback((message: StatusMessage) => {
    setStatusMessage(message);
  }, []);

  const validateRiderStatusForCheckIn = useCallback(async (riderId: string): Promise<boolean> => {
    if (!tour) {
      showStatusMessage({
        kind: 'error',
        text: 'Unable to validate rider status because no active tour is selected.',
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      return false;
    }

    try {
      let rider = null;
      if (!captureOffline) {
        try {
          rider = await getRiderById(tour.tourId, riderId);
        } catch (error) {
          if (!isNetworkError(error) || !OFFLINE_CACHE_ENABLED) throw error;
          rider = await getCachedRiderById(riderId);
        }
      } else {
        rider = await getCachedRiderById(riderId);
        if (!rider) {
          showStatusMessage({
            kind: 'error',
            text: `Rider ${riderId} is not in the offline data on this device.`,
            primaryAction: {
              label: 'OK',
              onPress: dismissStatusMessage,
            },
          });
          void playFailure('error');
          return false;
        }
      }
      const normalizedStatus = typeof rider?.status === 'string' && rider.status.trim().length > 0
        ? rider.status.trim().toUpperCase()
        : 'UNKNOWN';

      if (ALLOWED_TOUR_RIDER_STATUSES.has(normalizedStatus)) {
        return true;
      }

      showStatusMessage({
        kind: 'error',
        text: `Check-in not allowed for rider with status ${normalizedStatus}.`,
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      void playFailure('error');
      return false;
    } catch (error) {
      logger.error(TAG, `Failed to validate rider status for ${riderId}`, error);
      showStatusMessage({
        kind: 'error',
        text: isNetworkError(error) && !OFFLINE_CACHE_ENABLED
          ? CONNECTION_REQUIRED_MESSAGE
          : 'Unable to validate rider status. Please try again.',
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      void playFailure('error');
      return false;
    }
  }, [tour, captureOffline, dismissStatusMessage, showStatusMessage]);

  /**
   * Validate against the device cache and save the check-in on the device
   * (sent later by the sync engine). Returns the saved check-in, or null when
   * it was blocked (a message is shown).
   */
  const captureLocally = useCallback(async (request: CheckInRequest, stageId: string): Promise<CheckIn | null> => {
    if (!tour || !user) return null;
    const history = await getCheckInsByRider(request.riderId, request.rideId);
    const conflict = evaluateCheckInAgainstHistory(request, history);
    if (conflict && conflict.kind !== 'success') {
      const text = conflict.kind === 'override_required'
        ? `${conflict.message.replace(/ Override it with .*\?$/, '')} Changing it needs a connection.`
        : conflict.message;
      showStatusMessage({
        kind: conflict.kind === 'override_required' ? 'warning' : 'info',
        text,
        primaryAction: {
          label: 'OK',
          onPress: acknowledgeStatusAndReadyForNextScan,
        },
      });
      void playFailure('warning');
      return null;
    }
    return captureCheckInLocally({
      tourId: tour.tourId,
      request,
      stageId,
      ownerUserId: user.userId,
      checkedInBy: user.username,
    });
  }, [tour, user, showStatusMessage, acknowledgeStatusAndReadyForNextScan]);

  const submitCheckIn = useCallback(async (riderId: string, method: CheckInMethod, overrideRequested: boolean = false) => {
    if (!tour || !riderId || !activeRide) return;
    const blockedMessage = rideDayBlockedMessage(tour.tourId);
    if (blockedMessage) {
      void playFailure('warning');
      showStatusMessage({
        kind: 'warning',
        text: blockedMessage,
        primaryAction: {
          label: 'OK',
          onPress: acknowledgeStatusAndReadyForNextScan,
        },
      });
      return;
    }
    if (!checkInType) {
      showStatusMessage({
        kind: 'warning',
        text: 'Select a check-in type to continue.',
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      return;
    }

    const effectiveStage =
      checkInType === 'not_riding' || checkInType === 'float'
        ? (selectedStage ?? activeRide.stages.find((s) => s.type === StageType.START) ?? null)
        : selectedStage;

    if (checkInType !== 'quit_riding' && !effectiveStage) {
      showStatusMessage({
        kind: 'warning',
        text: 'Select a stage from the Dashboard header to enable check-in.',
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      return;
    }

    const validationError = getValidationMessage(checkInType, effectiveStage);
    if (validationError) {
      showStatusMessage({
        kind: 'warning',
        text: validationError,
        primaryAction: {
          label: 'OK',
          onPress: dismissStatusMessage,
        },
      });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const request: CheckInRequest = checkInType === 'quit_riding'
        ? {
            riderId,
            rideId: activeRide.rideId,
            method,
            isNotRiding: false,
            isQuitRiding: true,
          }
        : {
            riderId,
            rideId: activeRide.rideId,
            stageNumber: effectiveStage!.stageNumber,
            method,
            isNotRiding: checkInType === 'not_riding',
            isFloat: checkInType === 'float',
            floatNo: checkInType === 'float' ? (selectedFloatNo ?? undefined) : undefined,
            isQuitRiding: false,
          };

      const stageId = checkInType === 'quit_riding' ? '' : (effectiveStage?.stageId ?? '');
      let saveLocally = captureOffline;
      if (!saveLocally && !overrideRequested && OFFLINE_CACHE_ENABLED) {
        // Earlier offline check-ins go first; if they cannot be sent, queue this one behind them.
        saveLocally = !(await flushQueuedCheckIns().catch(() => false));
      }

      let outcome: Awaited<ReturnType<typeof createInteractiveCheckIn>> | Awaited<ReturnType<typeof overrideInteractiveCheckIn>> | null = null;
      if (!saveLocally) {
        try {
          outcome = overrideRequested
            ? await overrideInteractiveCheckIn(tour.tourId, request)
            : await createInteractiveCheckIn(tour.tourId, request);
        } catch (error) {
          if (isNetworkError(error) && !OFFLINE_CACHE_ENABLED) {
            logger.info(TAG, 'Server unreachable; web check-in not recorded', { riderId });
            showStatusMessage({
              kind: 'warning',
              text: CONNECTION_REQUIRED_MESSAGE,
              primaryAction: {
                label: 'OK',
                onPress: acknowledgeStatusAndReadyForNextScan,
              },
            });
            void playFailure('warning');
            return;
          }
          if (isNetworkError(error) && !overrideRequested) {
            logger.info(TAG, 'Server unreachable; saving check-in on device', { riderId });
            saveLocally = true;
          } else {
            const conflictMessage = getConflictMessage(error);
            if (conflictMessage) {
              logger.info(TAG, 'Check-in conflict handled in screen layer', {
                riderId,
                checkInType,
                stageNumber: effectiveStage?.stageNumber ?? null,
              });
              showStatusMessage({
                kind: 'info',
                text: conflictMessage,
                primaryAction: {
                  label: 'OK',
                  onPress: acknowledgeStatusAndReadyForNextScan,
                },
              });
              void playFailure('warning');
              return;
            }
            throw error;
          }
        }
      }

      if (saveLocally) {
        if (overrideRequested) {
          showStatusMessage({
            kind: 'warning',
            text: 'Changing a Start-stage check-in needs a connection. Try again when online.',
            primaryAction: {
              label: 'OK',
              onPress: acknowledgeStatusAndReadyForNextScan,
            },
          });
          void playFailure('warning');
          return;
        }
        const saved = await captureLocally(request, stageId);
        if (!saved) return;
        outcome = { kind: 'success', checkIn: saved };
      }

      if (!outcome) return;

      if (outcome.kind === 'override_required') {
        setIsSubmitting(false);
        showStatusMessage({
          kind: 'warning',
          text: outcome.message,
          secondaryAction: {
            label: 'Cancel',
            onPress: acknowledgeStatusAndReadyForNextScan,
          },
          primaryAction: {
            label: 'Override',
            onPress: () => {
              dismissStatusMessage();
              void submitCheckIn(riderId, method, true);
            },
          },
        });
        return;
      }

      if (outcome.kind === 'info_conflict') {
        logger.info(TAG, `Check-in informational outcome: ${outcome.reason}`, {
          riderId,
          checkInType,
          stageNumber: effectiveStage?.stageNumber ?? null,
        });
        showStatusMessage({
          kind: outcome.reason === 'quit_riding' || outcome.reason === 'not_riding' ? 'warning' : 'info',
          text: outcome.message,
          primaryAction: {
            label: 'OK',
            onPress: acknowledgeStatusAndReadyForNextScan,
          },
        });
        void playFailure('warning');
        return;
      }

      setCheckIns([outcome.checkIn, ...(checkIns ?? [])]);
      publishDashboardCheckInEvent({ checkIn: outcome.checkIn });
      void playSuccess();
      logger.info(TAG, `Check-in recorded${saveLocally ? ' on device' : ''}: ${riderId} at ${effectiveStage?.name ?? 'N/A'} (${checkInType})`);

      const riderName = getRiderDisplayName(riderId).name;

      const stageLabel =
        checkInType === 'regular'
          ? (effectiveStage?.name ?? 'Unknown')
          : checkInType === 'not_riding'
            ? 'Not Riding'
            : checkInType === 'float'
              ? ((activeRide.floats?.length ?? 0) > 1 && selectedFloatNo ? `Float-${selectedFloatNo}` : 'Float')
              : 'Quit Riding';

      const recentStage = saveLocally ? `${stageLabel} · saved offline` : stageLabel;
      setRecentCheckIns((prev) => [{ riderId, riderName, ts: Date.now(), stage: recentStage }, ...prev].slice(0, RECENT_CHECKINS_LIMIT));
      resetPendingEntry();
    } catch (err) {
      logger.error(TAG, 'Check-in submission failed', err);
      const message = err instanceof Error ? err.message : 'Check-in failed. Please try again.';
      showStatusMessage({
        kind: 'error',
        text: message,
        primaryAction: {
          label: 'OK',
          onPress: acknowledgeStatusAndReadyForNextScan,
        },
      });
      void playFailure('error');
    } finally {
      setIsSubmitting(false);
    }
  }, [
    tour,
    activeRide,
    checkInType,
    selectedStage,
    captureOffline,
    captureLocally,
    checkIns,
    setCheckIns,
    selectedFloatNo,
    getValidationMessage,
    dismissStatusMessage,
    showStatusMessage,
    acknowledgeStatusAndReadyForNextScan,
    getRiderDisplayName,
  ]);

  // -----------------------------------------------------------------------
  // Scan / manual entry handlers
  // -----------------------------------------------------------------------

  const handleBarcodeScan = useCallback(
    (result: BarcodeScanningResult) => {
      if (processingRef.current) return;

      const now = Date.now();
      if (now < scanCooldownUntilRef.current) return;

      processingRef.current = true;

      const releaseScanLock = () => {
        processingRef.current = false;
        scanCooldownUntilRef.current = 0;
        if (scanCooldownTimerRef.current) {
          clearTimeout(scanCooldownTimerRef.current);
          scanCooldownTimerRef.current = null;
        }
      };

      void playScanTick();
      void (async () => {
        try {
          const resolution = await resolveScannedRiderId(result.data);
          if (!resolution.ok) {
            void playFailure('error');
            Alert.alert('Scan Error', resolution.message, [{ text: 'OK', onPress: releaseScanLock }], {
              cancelable: false,
            });
            return;
          }

          const resolvedRiderId = resolution.riderId;
          const isRiderStatusAllowed = await validateRiderStatusForCheckIn(resolvedRiderId);
          if (!isRiderStatusAllowed) {
            releaseScanLock();
            return;
          }

          const scanWindowMs = scanPauseSeconds * 1000;
          scanCooldownUntilRef.current = Date.now() + scanWindowMs;
          if (scanCooldownTimerRef.current) {
            clearTimeout(scanCooldownTimerRef.current);
          }
          scanCooldownTimerRef.current = setTimeout(() => {
            processingRef.current = false;
            scanCooldownTimerRef.current = null;
          }, scanWindowMs);

          setPendingMethod(CheckInMethod.QR_SCAN);
          setScannedRiderId(resolvedRiderId);
          setStatusMessage(null);

          if (autoCheckIn) {
            void submitCheckIn(resolvedRiderId, CheckInMethod.QR_SCAN);
          }
        } catch (error) {
          logger.error(TAG, 'Failed to resolve scanned rider ID', error);
          void playFailure('error');

          const message = error instanceof Error ? error.message : 'Failed to process scanned QR code.';
          Alert.alert('Scan Error', message, [{ text: 'OK', onPress: releaseScanLock }], {
            cancelable: false,
          });
        }
      })();
    },
    [autoCheckIn, scanPauseSeconds, submitCheckIn, validateRiderStatusForCheckIn],
  );

  const confirmManualEntry = useCallback(async () => {
    const trimmed = manualRiderId.trim();
    if (!trimmed) return;

    const isRiderStatusAllowed = await validateRiderStatusForCheckIn(trimmed);
    if (!isRiderStatusAllowed) {
      return;
    }

    setPendingMethod(CheckInMethod.MANUAL);
    setScannedRiderId(trimmed);
    setShowManualEntry(false);
    setStatusMessage(null);
    processingRef.current = true;

    if (autoCheckIn) {
      void submitCheckIn(trimmed, CheckInMethod.MANUAL);
    }
  }, [manualRiderId, autoCheckIn, submitCheckIn, validateRiderStatusForCheckIn]);

  const handleRescan = () => {
    resetPendingEntry();
  };

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  if (!activeRide) {
    return (
      <View style={styles.container}>
        <View style={styles.placeholderCenter}>
          <Text style={styles.placeholderText}>Select a ride from the Dashboard to enable Check-In.</Text>
        </View>
      </View>
    );
  }

  if (isHistorical) {
    return (
      <View style={styles.container}>
        <View style={styles.placeholderCenter}>
          <MaterialIcons name="lock-outline" size={40} color={COLORS.gray[400]} />
          <Text style={styles.placeholderText}>Check-in is disabled while viewing a historical ride.</Text>
        </View>
      </View>
    );
  }

  const typeOptions: {
    type: CheckInType;
    label: string;
    icon: keyof typeof MaterialIcons.glyphMap;
    enabled: boolean;
    floatNo?: number;
  }[] = [];

  const showNotRidingOption = canCheckInNR && !getValidationMessage('not_riding', null);
  const showQuitRidingOption = canCheckInQR && !getValidationMessage('quit_riding', null);

  if (canCheckInRegular) typeOptions.push({ type: 'regular', label: 'Regular', icon: 'qr-code-scanner', enabled: true });
  if (showNotRidingOption) {
    typeOptions.push({
      type: 'not_riding',
      label: 'Not Riding',
      icon: 'do-not-disturb',
      enabled: true,
    });
  }
  if (showQuitRidingOption) {
    typeOptions.push({
      type: 'quit_riding',
      label: 'Quit Riding',
      icon: 'cancel',
      enabled: true,
    });
  }
  if (canCheckInRegular && (activeRide.floats?.length ?? 0) > 0) {
    activeRide.floats!.forEach((floatDef) => {
      typeOptions.push({
        type: 'float',
        label: activeRide.floats!.length > 1 ? `Float-${floatDef.floatNo}` : 'Float',
        icon: 'local-shipping',
        enabled: activeRide.status === RideStatus.OPEN,
        floatNo: floatDef.floatNo,
      });
    });
  }

  const typeLabel =
    checkInType === 'not_riding'
      ? 'Not Riding'
      : checkInType === 'quit_riding'
        ? 'Quit Riding'
        : checkInType === 'float'
          ? ((activeRide.floats?.length ?? 0) > 1 && selectedFloatNo ? `Float-${selectedFloatNo}` : 'Float')
          : checkInType === 'regular'
            ? 'Regular'
            : '—';
  const stageDisplayName = selectedStage?.name
    ?? (selectedStageNumber != null ? activeRide.stages.find((s) => s.stageNumber === selectedStageNumber)?.name : undefined)
    ?? '—';

  const showInfoCard = !!scannedRiderId && !statusMessage && !showManualEntry && !isSubmitting;
  const showScannerReview = !!scannedRiderId && !autoCheckIn && !statusMessage && !showManualEntry && !isSubmitting;
  const showAutoSubmitting = !!scannedRiderId && isSubmitting && !statusMessage && !showManualEntry;

  const statusColor = statusMessage
    ? statusMessage.kind === 'error' ? COLORS.danger : statusMessage.kind === 'warning' ? COLORS.warning : COLORS.primary
    : COLORS.primary;
  const statusIconName = statusMessage
    ? statusMessage.kind === 'error' ? 'error' : statusMessage.kind === 'warning' ? 'warning-amber' : 'info-outline'
    : 'info-outline';
  const isScannerMessageActive = Boolean(statusMessage);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Section 1: type selector + scanner + manual entry */}
      <View style={styles.topSection}>
        {typeOptions.length > 0 && (
          <View style={styles.typeSelectorRow}>
            {typeOptions.map((opt) => {
              const isSelected =
                checkInType === opt.type &&
                (opt.type !== 'float' || selectedFloatNo === (opt.floatNo ?? null));
              return (
                <TouchableOpacity
                  key={opt.type === 'float' ? `${opt.type}-${opt.floatNo ?? 'default'}` : opt.type}
                  style={[styles.typeChip, isSelected && styles.typeChipSelected, !opt.enabled && styles.typeChipDisabled]}
                  onPress={() => handleSelectType(opt.type, opt.enabled, opt.floatNo)}
                >
                  <MaterialIcons name={opt.icon} size={16} color={isSelected ? COLORS.white : COLORS.textPrimary} />
                  <Text style={[styles.typeChipText, isSelected && styles.typeChipTextSelected]}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {stageValidationMessage ? (
          <View style={styles.hintBox}>
            <MaterialIcons name="info-outline" size={20} color={COLORS.primary} />
            <Text style={styles.hintText}>{stageValidationMessage}</Text>
          </View>
        ) : !permission?.granted ? (
          <View style={styles.permissionContainer}>
            <MaterialIcons name="camera-alt" size={40} color={COLORS.gray[400]} />
            <Text style={styles.permissionText}>Camera access is required for QR scanning.</Text>
            <TouchableOpacity style={styles.primaryButton} onPress={requestPermission}>
              <Text style={styles.primaryButtonText}>Grant Camera Access</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.scannerContainer}>
            {isScannerMessageActive ? (
              <View style={styles.scannerMessageContainer}>
                <View style={styles.scannerMessageHeader}>
                  <MaterialIcons name={statusIconName} size={20} color={statusColor} />
                  <Text style={[styles.scannerMessageTitle, { color: statusColor }]}>QR Code scanner</Text>
                </View>
                <Text style={styles.scannerMessageText}>{statusMessage?.text}</Text>
                <View style={styles.scannerMessageActions}>
                  {statusMessage?.secondaryAction ? (
                    <TouchableOpacity
                      style={[styles.secondaryButton, styles.scannerMessageButton]}
                      onPress={statusMessage.secondaryAction.onPress}
                    >
                      <Text style={styles.secondaryButtonText}>{statusMessage.secondaryAction.label}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {statusMessage?.primaryAction ? (
                    <TouchableOpacity
                      style={[styles.primaryButton, styles.scannerMessageButton]}
                      onPress={statusMessage.primaryAction.onPress}
                    >
                      <Text style={styles.primaryButtonText}>{statusMessage.primaryAction.label}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ) : showManualEntry ? (
              <View style={styles.scannerManualContainer}>
                <Text style={styles.scannerManualTitle}>Manual check-in</Text>
                <Text style={styles.scannerMessageText}>Enter the rider ID to continue without scanning.</Text>
                <View style={styles.manualInputRow}>
                  <TextInput
                    style={styles.manualInput}
                    value={manualRiderId}
                    onChangeText={setManualRiderId}
                    placeholder="e.g. R1, R57"
                    placeholderTextColor={COLORS.textDisabled}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoFocus
                    onSubmitEditing={confirmManualEntry}
                  />
                  <TouchableOpacity
                    style={[styles.primaryButton, styles.manualSubmitButton, !manualRiderId.trim() && styles.disabledButton]}
                    onPress={confirmManualEntry}
                    disabled={!manualRiderId.trim()}
                  >
                    <Text style={styles.primaryButtonText}>Go</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.scannerMessageActions}>
                  <TouchableOpacity style={[styles.secondaryButton, styles.scannerMessageButton]} onPress={() => setShowManualEntry(false)}>
                    <Text style={styles.secondaryButtonText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : showScannerReview ? (
              <View style={styles.scannerActionContainer}>
                <Text style={styles.scannerManualTitle}>Scanner paused</Text>
                <Text style={styles.scannerMessageText}>Confirm or rescan to continue.</Text>
                <View style={styles.scannerMessageActions}>
                  <TouchableOpacity
                    style={[styles.secondaryButton, styles.scannerMessageButton]}
                    onPress={handleRescan}
                    disabled={isSubmitting}
                  >
                    <Text style={styles.secondaryButtonText}>Rescan</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryButton, styles.scannerMessageButton, isSubmitting && styles.disabledButton]}
                    onPress={() => void submitCheckIn(scannedRiderId, pendingMethod)}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator color={COLORS.white} size="small" />
                    ) : (
                      <Text style={styles.primaryButtonText}>Confirm</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
                {isFocused && (
                  <CameraView
                    style={styles.camera}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={scannedRiderId ? undefined : handleBarcodeScan}
                  />
                )}
                <View style={styles.scannerOverlay}>
                  <View style={styles.scannerFrame} />
                  {canManualCheckIn && (
                    <TouchableOpacity
                      style={styles.manualPromptButton}
                      onPress={() => {
                        setManualRiderId('');
                        setShowManualEntry(true);
                      }}
                    >
                      <Text style={styles.manualEntryLinkText}>Enter Rider ID manually</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}
          </View>
        )}
      </View>

      {/* Section 2: auto check-in toggle + confirm card */}
      <View style={styles.middleSection}>
        <View style={styles.autoCheckRow}>
          <Text style={styles.autoCheckLabel}>Auto check-in</Text>
          <Switch value={autoCheckIn} onValueChange={(v: boolean) => toggleAutoCheckIn(v)} />
        </View>

        {showInfoCard ? (
          <View style={styles.confirmCard}>
            <View style={styles.confirmRow}>
              <Text style={styles.confirmLabel}>Rider ID</Text>
              <Text style={styles.confirmRiderId}>{scannedRiderId}</Text>
            </View>
            <View style={styles.confirmRow}>
              <Text style={styles.confirmLabel}>Name</Text>
              <Text style={scannedRiderDisplay.isAnomaly ? styles.confirmValueAnomaly : styles.confirmValue}>{scannedRiderDisplay.name}</Text>
            </View>
            {checkInType && checkInType !== 'quit_riding' && (
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>Stage</Text>
                <Text style={styles.confirmValue}>{stageDisplayName}</Text>
              </View>
            )}
            <View style={styles.confirmRow}>
              <Text style={styles.confirmLabel}>Type</Text>
              <Text style={styles.confirmValue}>{typeLabel}</Text>
            </View>
          </View>
        ) : showAutoSubmitting ? (
          <View style={styles.autoSubmittingRow}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text style={styles.autoSubmittingText}>Checking in {scannedRiderId}…</Text>
          </View>
        ) : (
          <Text style={styles.placeholderHint}>
            Scan a rider QR code{canManualCheckIn ? ' or enter a Rider ID manually' : ''} to begin.
          </Text>
        )}
      </View>

      {/* Section 3: recent check-ins on this device */}
      <View style={[styles.recentSection, { paddingBottom: bottomInsetPadding }]}>
        <Text style={styles.recentTitle}>Recent Check-ins</Text>
        {recentCheckIns.length === 0 ? (
          <Text style={styles.recentEmpty}>No check-ins yet this session.</Text>
        ) : (
          recentCheckIns.map((entry, idx) => (
            <Text key={`${entry.riderId}-${entry.ts}-${idx}`} style={styles.recentLine} numberOfLines={1}>
              <Text style={styles.recentRiderId}>{entry.riderId}</Text>
              <Text> - </Text>
              <Text style={entry.riderName === 'Unknown' ? styles.recentRiderNameAnomaly : styles.recentRiderName}>{entry.riderName || 'Unknown'}</Text>
              <Text> - </Text>
              <Text style={styles.recentStage}>{entry.stage}</Text>
            </Text>
          ))
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  placeholderCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  placeholderText: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    fontSize: 14,
  },

  // Section 1 — top
  topSection: {
    flex: 1,
    padding: 12,
    minHeight: 220,
  },
  typeSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  typeChipSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  typeChipDisabled: {
    opacity: 0.45,
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  typeChipTextSelected: {
    color: COLORS.white,
  },
  hintBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    padding: 12,
  },
  hintText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  scannerContainer: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
    minHeight: 160,
    backgroundColor: COLORS.gray[100],
  },
  scannerMessageContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: COLORS.white,
  },
  scannerManualContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: COLORS.white,
  },
  scannerActionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: COLORS.white,
  },
  scannerMessageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  scannerMessageTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  scannerManualTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  scannerMessageText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 12,
  },
  scannerMessageActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    justifyContent: 'center',
  },
  scannerMessageButton: {
    minWidth: 96,
    paddingHorizontal: 14,
  },
  manualPromptButton: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  camera: {
    flex: 1,
  },
  scannerOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: QR_SCANNER_COLORS.overlay,
  },
  scannerFrame: {
    width: 180,
    height: 180,
    borderWidth: 3,
    borderColor: QR_SCANNER_COLORS.frame,
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  permissionText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },

  // Manual entry
  manualEntryArea: {
    marginTop: 10,
  },
  manualEntryLinkText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '600',
  },
  manualInputRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  manualInput: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  manualSubmitButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
  },

  // Section 2 — middle
  middleSection: {
    height: 220,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.gray[100],
    justifyContent: 'center',
  },
  autoCheckRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  autoCheckLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  placeholderHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: 8,
  },
  autoSubmittingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  autoSubmittingText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },

  // Confirmation card
  confirmCard: {
    backgroundColor: COLORS.white,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray[100],
  },
  confirmLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  confirmValue: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  confirmValueAnomaly: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.danger,
  },
  confirmRiderId: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontFamily: Platform.OS === 'android' ? 'monospace' : monospaceFont,
    fontWeight: '400',
  },
  // Section 3 — recent check-ins
  recentSection: {
    maxHeight: 150,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.gray[100],
  },
  recentTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  recentEmpty: {
    fontSize: 12,
    color: COLORS.textDisabled,
  },
  recentLine: {
    fontSize: 13,
    color: COLORS.textPrimary,
    paddingVertical: 2,
    flexDirection: 'row',
  },
  recentRiderId: {
    fontFamily: Platform.OS === 'android' ? 'monospace' : monospaceFont,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  recentRiderName: {
    fontFamily: Platform.OS === 'android' ? 'monospace' : monospaceFont,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  recentRiderNameAnomaly: {
    fontFamily: Platform.OS === 'android' ? 'monospace' : monospaceFont,
    fontSize: 13,
    color: COLORS.danger,
  },
  recentStage: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },

  // Buttons
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    backgroundColor: COLORS.gray[100],
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: COLORS.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.5,
  },
});
