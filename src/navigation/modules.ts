/**
 * Module/section registry for the Home hub and the web sidebar (SideNav).
 *
 * Visibility predicates must match the route registration gates in
 * AppNavigator.tsx. An entry without `getTarget` stays hidden (used for
 * routes that are not registered yet).
 *
 * See docs/SolutionDesign.md § Navigation Structure and
 * docs/Event-Engine-Design.md § Navigation.
 */

import { useMemo } from 'react';
import type { ComponentProps } from 'react';
import { CommonActions } from '@react-navigation/native';
import type { MaterialIcons } from '@expo/vector-icons';
import { useAuth, AuthUser } from '../context/AuthContext';
import { usePaymentsConfig } from '../context/PaymentsConfigContext';
import { useTour } from '../context/TourContext';
import { Permission, Tour, UserRole } from '../types/models';
import { AppStackParamList } from '../types/navigation';
import { NO_PAYMENTS_ACCESS, PaymentsAccess } from '../utils/paymentVisibility';
import { hasPermission } from '../utils/permissions';
import { isTourFeatureAvailable, TourFeature } from '../utils/tourSelection';

export type ModuleIconName = ComponentProps<typeof MaterialIcons>['name'];

export type ModuleTarget = {
  [K in keyof AppStackParamList]: { route: K; params: AppStackParamList[K] };
}[keyof AppStackParamList];

export interface ModuleEntry {
  id: string;
  title: string;
  icon: ModuleIconName;
  /** Sub-group label inside a section (e.g. "User management"). */
  group?: string;
  /** Set when the entry is disabled for some tour statuses */
  tourFeature?: TourFeature;
  isVisible: (user: AuthUser, payments: PaymentsAccess) => boolean;
  getTarget?: (user: AuthUser) => ModuleTarget;
}

export interface ModuleSection {
  id: string;
  title: string;
  entries: ModuleEntry[];
}

export interface VisibleModuleEntry {
  id: string;
  title: string;
  icon: ModuleIconName;
  group?: string;
  target: ModuleTarget;
  /** Shown, but not usable with the selected tour */
  disabled: boolean;
}

export interface VisibleModuleSection {
  id: string;
  title: string;
  entries: VisibleModuleEntry[];
}

const isAdministrator = (user: AuthUser) => user.userRole === UserRole.ADMINISTRATOR;
const can = (permission: Permission) => (user: AuthUser) => hasPermission(user.userRole, permission);

const canManageTours = (user: AuthUser) =>
  user.userRole === UserRole.ADMINISTRATOR || user.userRole === UserRole.SUPER_USER;

export const MODULE_SECTIONS: ModuleSection[] = [
  {
    id: 'operations',
    title: 'Operations',
    entries: [
      {
        id: 'ride-day',
        tourFeature: 'rideDay',
        title: 'Ride Day',
        icon: 'directions-bike',
        isVisible: (user) =>
          hasPermission(user.userRole, Permission.VIEW_DASHBOARD)
          || hasPermission(user.userRole, Permission.CHECKIN_RIDER),
        getTarget: () => ({ route: 'MainTabs', params: undefined }),
      },
      {
        id: 'events-home',
        title: 'Events',
        icon: 'event',
        isVisible: (user) =>
          hasPermission(user.userRole, Permission.EVENT_SCAN)
          || hasPermission(user.userRole, Permission.VIEW_DASHBOARD)
          || hasPermission(user.userRole, Permission.MANAGE_EVENT_OCCURRENCES),
        getTarget: () => ({ route: 'EventsHome', params: undefined }),
      },
      {
        id: 'applicants',
        title: 'Applicants',
        icon: 'how-to-reg',
        isVisible: can(Permission.MANAGE_APPLICANTS),
        getTarget: () => ({ route: 'Applicants', params: undefined }),
      },
      {
        // Room allocation (upload + manual); hotels are defined under Tour setup.
        id: 'hotel-management',
        title: 'Hotels',
        icon: 'hotel',
        isVisible: can(Permission.MANAGE_HOTEL_ALLOCATIONS),
        getTarget: () => ({ route: 'HotelManagement', params: undefined }),
      },
    ],
  },
  {
    id: 'payments',
    title: 'Payments',
    entries: [
      {
        id: 'payments-dashboard',
        title: 'Payments dashboard',
        icon: 'payments',
        isVisible: (_user, payments) => payments.dashboard,
        getTarget: () => ({ route: 'PaymentsDashboard', params: undefined }),
      },
      {
        id: 'payment-requests',
        title: 'Payment requests',
        icon: 'request-quote',
        isVisible: (_user, payments) => payments.requests,
        getTarget: () => ({ route: 'PaymentRequests', params: undefined }),
      },
      {
        id: 'payment-exceptions',
        title: 'Payment exceptions',
        icon: 'report-problem',
        isVisible: (_user, payments) => payments.exceptions,
        getTarget: () => ({ route: 'PaymentExceptions', params: undefined }),
      },
      {
        id: 'payment-reconciliation',
        title: 'Reconciliation',
        icon: 'account-balance',
        isVisible: (_user, payments) => payments.reconciliation,
        getTarget: () => ({ route: 'PaymentReconciliation', params: undefined }),
      },
      {
        id: 'payment-settings',
        title: 'Payment settings',
        icon: 'settings',
        isVisible: (_user, payments) => payments.settings,
        getTarget: () => ({ route: 'PaymentSettings', params: undefined }),
      },
    ],
  },
  {
    id: 'tour-setup',
    title: 'Tour setup',
    entries: [
      {
        id: 'tour-management',
        title: 'Define / Update tour',
        icon: 'edit-road',
        isVisible: canManageTours,
        getTarget: (user) => ({ route: 'TourManagement', params: { readOnly: !isAdministrator(user) } }),
      },
      {
        id: 'ride-status-management',
        tourFeature: 'rideStatus',
        title: 'Ride status',
        icon: 'route',
        isVisible: isAdministrator,
        getTarget: () => ({ route: 'RideStatusManagement', params: undefined }),
      },
      {
        id: 'event-definitions',
        title: 'Event definitions',
        icon: 'event-note',
        isVisible: can(Permission.MANAGE_EVENTS),
        getTarget: () => ({ route: 'EventDefinitionList', params: undefined }),
      },
      {
        id: 'hotel-definitions',
        title: 'Hotel definitions',
        icon: 'domain',
        isVisible: can(Permission.MANAGE_HOTEL_ALLOCATIONS),
        getTarget: () => ({ route: 'HotelDefinitions', params: undefined }),
      },
      {
        id: 'rider-profile-definitions',
        title: 'Rider profiles',
        icon: 'badge',
        isVisible: can(Permission.RIDER_PROFILE_DEFINITION_MANAGE),
        getTarget: () => ({ route: 'RiderProfileDefinitions', params: undefined }),
      },
      {
        id: 'artifacts',
        title: 'Artifacts',
        icon: 'perm-media',
        isVisible: isAdministrator,
        getTarget: () => ({ route: 'Artifacts', params: undefined }),
      },
      {
        id: 'personal-codes',
        title: 'Personal codes',
        icon: 'pin',
        isVisible: can(Permission.MANAGE_PERSONAL_CODES),
        getTarget: () => ({ route: 'PersonalCodes', params: undefined }),
      },
    ],
  },
  {
    id: 'people',
    title: 'People',
    entries: [
      {
        id: 'user-onboarding',
        title: 'Onboard user',
        icon: 'person-add',
        isVisible: isAdministrator,
        getTarget: () => ({ route: 'UserOnboarding', params: undefined }),
      },
      {
        id: 'user-enable-disable',
        title: 'Enable / Disable user',
        icon: 'toggle-on',
        isVisible: isAdministrator,
        getTarget: () => ({ route: 'UserEnableDisable', params: undefined }),
      },
      {
        id: 'user-modify',
        title: 'Modify user',
        icon: 'edit',
        isVisible: isAdministrator,
        getTarget: () => ({ route: 'UserModify', params: undefined }),
      },
      {
        id: 'user-delete',
        title: 'Delete user',
        icon: 'delete-outline',
        isVisible: isAdministrator,
        getTarget: () => ({ route: 'UserDelete', params: undefined }),
      },
      {
        id: 'tour-assignments',
        title: 'Tour assignments',
        icon: 'assignment-ind',
        isVisible: can(Permission.MANAGE_TOUR_USERS),
        getTarget: () => ({ route: 'TourUserAssignment', params: undefined }),
      },
      {
        id: 'rider-exit',
        tourFeature: 'riderExit',
        title: 'Rider exit',
        icon: 'exit-to-app',
        isVisible: can(Permission.RIDER_EXIT),
        getTarget: () => ({ route: 'RiderExit', params: undefined }),
      },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    entries: [
      {
        id: 'notifications-announce',
        title: 'Announce',
        icon: 'campaign',
        isVisible: can(Permission.NOTIFICATION_MANAGE),
        getTarget: () => ({ route: 'NotificationAnnounce', params: undefined }),
      },
      {
        id: 'notification-rules',
        title: 'Notification rules',
        icon: 'notifications-active',
        isVisible: can(Permission.NOTIFICATION_MANAGE),
        getTarget: () => ({ route: 'NotificationRules', params: undefined }),
      },
      {
        id: 'notification-reminders',
        title: 'Send reminders',
        icon: 'notifications',
        isVisible: can(Permission.NOTIFICATION_MANAGE),
        getTarget: () => ({ route: 'NotificationReminders', params: undefined }),
      },
    ],
  },
];

export interface VisibleModules {
  sections: VisibleModuleSection[];
  entries: VisibleModuleEntry[];
  /** False when the user reaches only one entry (auto-entered, no Home/sidebar). */
  hasHome: boolean;
}

export function useVisibleModules(): VisibleModules {
  const { user } = useAuth();
  const { tour } = useTour();
  const { access } = usePaymentsConfig();

  return useMemo(() => {
    const sections = user ? getVisibleModuleSections(user, tour, access) : [];
    const entries = sections.flatMap((section) => section.entries);
    return { sections, entries, hasHome: entries.length > 1 };
  }, [user, tour, access]);
}

/**
 * Sections and entries the user can reach. Empty sections are omitted.
 */
export function getVisibleModuleSections(
  user: AuthUser,
  tour: Tour | null,
  payments: PaymentsAccess = NO_PAYMENTS_ACCESS,
): VisibleModuleSection[] {
  return MODULE_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    entries: section.entries.flatMap((entry): VisibleModuleEntry[] => {
      if (!entry.getTarget || !entry.isVisible(user, payments)) return [];
      return [{
        id: entry.id,
        title: entry.title,
        icon: entry.icon,
        group: entry.group,
        target: entry.getTarget(user),
        disabled: Boolean(entry.tourFeature) && !isTourFeatureAvailable(tour, entry.tourFeature!),
      }];
    }),
  })).filter((section) => section.entries.length > 0);
}

export const HOME_TARGET: ModuleTarget = { route: 'Home', params: undefined };

/** Returns to Home (the action behind a module screen's Home header icon). */
export function goHomeAction() {
  return navigateToModuleAction(HOME_TARGET);
}

/** Navigates to the target, returning to it if it is already in the stack. */
export function navigateToModuleAction(target: ModuleTarget) {
  return CommonActions.navigate(target.route, target.params, { pop: true });
}

/** Replaces the whole stack with the target (single-module auto-enter). */
export function resetToModuleAction(target: ModuleTarget) {
  return CommonActions.reset({ index: 0, routes: [{ name: target.route, params: target.params }] });
}
