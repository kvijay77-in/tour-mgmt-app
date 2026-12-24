/**
 * Navigation types for React Navigation
 *
 * See docs/SolutionDesign.md § Navigation Structure and
 * /memories/repo/spa-to-multiscreen-migration-plan.md for the phased rollout.
 */

import { Ride } from './models';

// ============================================================================
// AUTH STACK — rendered by src/navigation/AuthNavigator.tsx
// ============================================================================

export type AuthStackParamList = {
  Login: { prefillUsername?: string; externalError?: string } | undefined;
  ForgotPassword: { username?: string } | undefined;
  NewPassword: { username: string; rememberMe: boolean };
};

// ============================================================================
// APP STACK (authenticated) — rendered by src/navigation/AppNavigator.tsx
//
// Phase 1 added CheckIn + admin routes (admin routes registered conditionally
// on isAdministrator). Phase 2 adds ChangePassword.
// ============================================================================

export type AppStackParamList = {
  Home: undefined;
  MainTabs: undefined;
  RideInfo: { ride: Ride; source?: 'dashboard' | 'menu' };
  ChangePassword: undefined;
  /** Unsent / failed data captured on this device (offline sync) */
  SyncStatus: undefined;
  /** Per-device offline sync settings (mobile, non-GUEST) */
  AdvancedSettings: undefined;
  /** Pick the tour context and how it is remembered (several tours / tour managers) */
  ChangeTour: undefined;
  Artifacts: undefined;
  RideStatusManagement: undefined;
  UserOnboarding: undefined;
  UserEnableDisable: undefined;
  UserDelete: undefined;
  UserModify: undefined;
  TourManagement: { readOnly: boolean };
  // Event engine Phase 3
  EventsHome: undefined;
  EventDefinitionList: undefined;
  EventDefinitionEditor: { eventId?: string; mode?: 'view' | 'edit' } | undefined;
  OccurrenceManagement: { eventId: string; occurrenceMissing?: boolean };
  /** tourId: the tour a notification was about */
  Applicants: { tourId?: string } | undefined;
  PersonalCodes: { tourOnly?: boolean } | undefined;
  OccurrenceRegistrations: { eventId: string; occurrenceId: string };
  // Event engine Phase 4/5: tabbed occurrence dashboard (Progress | Scan | Log)
  EventOccurrence: { eventId: string; occurrenceId: string; initialTab?: EventOccurrenceTab };
  BaggageReconciliation: { eventId: string; occurrenceId: string };
  /** eventId/occurrenceId focus the view (dashboard drill-down) */
  RiderProgress: { riderId: string; eventId?: string; occurrenceId?: string };
  // Event engine Phase 6
  HotelManagement: undefined;
  HotelDefinitions: undefined;
  HotelAllocationUpload: undefined;
  HotelAllocationAdjust: { riderId: string; stayDate: string };
  // Event engine Phase 7
  RiderExit: undefined;
  TourUserAssignment: { userId?: string } | undefined;
  RiderProfileDefinitions: undefined;
  Notifications: undefined;
  NotificationAnnounce: undefined;
  NotificationRules: undefined;
  NotificationReminders: undefined;
  // Payments
  PaymentsDashboard: undefined;
  PaymentOrders: undefined;
  PaymentOrderDetail: { tourId: string; orderId: string };
  PaymentRequests: undefined;
  PaymentRequestCreate: undefined;
  /** tourId: opened for one tour, as a drill-down */
  PaymentExceptions: { tourId?: string } | undefined;
  PaymentReconciliation: undefined;
  Settlements: undefined;
  SettlementDetail: { settlementId: string };
  BankUploads: undefined;
  /** Without an uploadId: a new upload */
  BankUpload: { uploadId?: string } | undefined;
  /** lineId shows that line of the upload alone */
  BankLines: { uploadId?: string; lineId?: string } | undefined;
  BankFormats: undefined;
  ReconciliationReport: undefined;
  PaymentSettings: undefined;
};

// Phase 2: Main tab navigator (Dashboard, CheckIn, Log)
export type MainTabParamList = {
  Dashboard: undefined;
  CheckIn: undefined;
  Log: undefined;
};

export type EventOccurrenceTab = 'Progress' | 'Scan' | 'Log';

export type EventOccurrenceTabParamList = Record<EventOccurrenceTab, undefined>;
