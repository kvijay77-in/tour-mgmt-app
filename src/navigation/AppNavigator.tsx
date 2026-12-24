/**
 * App Navigator — authenticated stack.
 *
 * Screen layout rule: every screen uses ScreenHeader and is pushed. A module
 * opened from Home/SideNav shows the Home icon; drill-down screens show back.
 * Only short tasks (Change password, Change tour, Upload hotel allocations)
 * and the Ride info card are full-screen modals, closed with ✕.
 *
 * Phase 1 added CheckIn + admin screens as stack routes (Modal→stack
 * migration). Admin routes are registered conditionally on isAdministrator.
 * Phase 2 adds ChangePassword as a stack route.
 *
 * Event engine Phase 2: Home hub is the initial route; on web at widths
 * ≥ DESKTOP_MIN_WIDTH the stack is rendered beside a persistent SideNav.
 *
 * See /memories/repo/spa-to-multiscreen-migration-plan.md (Phase 1, Phase 2).
 */

import React, { useEffect } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { createNativeStackNavigator, NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppStackParamList } from '../types/navigation';
import { useAuth } from '../context/AuthContext';
import { useTour } from '../context/TourContext';
import { UserRole } from '../types/models';
import { DESKTOP_MIN_WIDTH } from '../constants/layout';
import HomeScreen from '../screens/home/HomeScreen';
import SideNav from '../components/common/SideNav';
import { goHomeAction, resetToModuleAction, useVisibleModules } from './modules';
import { isTourFeatureAvailable, TourFeature } from '../utils/tourSelection';
import RideInfoScreen from '../screens/dashboard/RideInfoScreen';
import MainTabNavigator from './MainTabNavigator';
import { RideSessionProvider } from '../context/RideSessionContext';
import ChangePasswordScreen from '../screens/auth/ChangePasswordScreen';
import SyncStatusScreen from '../screens/settings/SyncStatusScreen';
import AdvancedSettingsScreen from '../screens/settings/AdvancedSettingsScreen';
import ChangeTourScreen from '../screens/tour/ChangeTourScreen';
import ArtifactsScreen from '../screens/admin/ArtifactsScreen';
import RideStatusManagementScreen from '../screens/admin/RideStatusManagementScreen';
import UserOnboardingScreen from '../screens/admin/UserOnboardingScreen';
import UserEnableDisableScreen from '../screens/admin/UserEnableDisableScreen';
import UserDeleteScreen from '../screens/admin/UserDeleteScreen';
import UserModifyScreen from '../screens/admin/UserModifyScreen';
import TourManagementScreen from '../screens/admin/TourManagementScreen';
import { rideDayBlockedMessage } from '../services/api/tourWriteGuard';
import EventsHomeScreen from '../screens/events/EventsHomeScreen';
import EventDefinitionListScreen from '../screens/events/EventDefinitionListScreen';
import EventDefinitionEditorScreen from '../screens/events/EventDefinitionEditorScreen';
import OccurrenceManagementScreen from '../screens/events/OccurrenceManagementScreen';
import ApplicantsScreen from '../screens/events/ApplicantsScreen';
import PersonalCodesScreen from '../screens/admin/PersonalCodesScreen';
import OccurrenceRegistrationsScreen from '../screens/events/OccurrenceRegistrationsScreen';
import EventOccurrenceTabNavigator from './EventOccurrenceTabNavigator';
import BaggageReconciliationScreen from '../screens/events/BaggageReconciliationScreen';
import RiderProgressScreen from '../screens/events/RiderProgressScreen';
import HotelManagementScreen from '../screens/events/HotelManagementScreen';
import HotelDefinitionsScreen from '../screens/events/HotelDefinitionsScreen';
import HotelAllocationUploadScreen from '../screens/events/HotelAllocationUploadScreen';
import HotelAllocationAdjustScreen from '../screens/events/HotelAllocationAdjustScreen';
import RiderExitScreen from '../screens/admin/RiderExitScreen';
import TourUserAssignmentScreen from '../screens/admin/TourUserAssignmentScreen';
import RiderProfileDefinitionsScreen from '../screens/admin/RiderProfileDefinitionsScreen';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';
import NotificationAnnounceScreen from '../screens/admin/NotificationAnnounceScreen';
import NotificationRulesScreen from '../screens/admin/NotificationRulesScreen';
import NotificationRemindersScreen from '../screens/admin/NotificationRemindersScreen';
import PaymentSettingsScreen from '../screens/payments/PaymentSettingsScreen';
import PaymentsDashboardScreen from '../screens/payments/PaymentsDashboardScreen';
import PaymentOrdersScreen from '../screens/payments/PaymentOrdersScreen';
import PaymentOrderDetailScreen from '../screens/payments/PaymentOrderDetailScreen';
import PaymentRequestsScreen from '../screens/payments/PaymentRequestsScreen';
import PaymentRequestCreateScreen from '../screens/payments/PaymentRequestCreateScreen';
import PaymentExceptionsScreen from '../screens/payments/PaymentExceptionsScreen';
import ReconciliationScreen from '../screens/payments/ReconciliationScreen';
import SettlementsScreen from '../screens/payments/SettlementsScreen';
import SettlementDetailScreen from '../screens/payments/SettlementDetailScreen';
import BankUploadsScreen from '../screens/payments/BankUploadsScreen';
import BankUploadScreen from '../screens/payments/BankUploadScreen';
import BankLinesScreen from '../screens/payments/BankLinesScreen';
import BankFormatsScreen from '../screens/payments/BankFormatsScreen';
import ReconciliationReportScreen from '../screens/payments/ReconciliationReportScreen';
import { usePaymentsConfig } from '../context/PaymentsConfigContext';
import { EventSessionProvider } from '../context/EventSessionContext';
import { SyncStatusProvider } from '../context/SyncStatusContext';
import { Permission } from '../types/models';
import { canUseAdvancedSettings, hasPermission } from '../utils/permissions';

const Stack = createNativeStackNavigator<AppStackParamList>();

/**
 * Keeps a screen unmounted (so it makes no API calls) while the selected tour
 * does not allow it, and returns to Home once the screen is in front: after a
 * tour switch, a status change or a notification tap.
 */
function TourFeatureGate({ feature, children }: { feature: TourFeature; children: React.ReactNode }) {
  const { tour } = useTour();
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const available = isTourFeatureAvailable(tour, feature);

  useEffect(() => {
    if (!available && isFocused) {
      navigation.dispatch(resetToModuleAction({ route: 'Home', params: undefined }));
    }
  }, [available, isFocused, navigation]);

  return available ? <>{children}</> : null;
}

function RideInfoRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'RideInfo'>) {
  return <RideInfoScreen ride={route.params.ride} onClose={() => navigation.goBack()} />;
}

function ChangePasswordRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'ChangePassword'>) {
  return <ChangePasswordScreen onClose={() => navigation.goBack()} />;
}

function SyncStatusRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'SyncStatus'>) {
  return <SyncStatusScreen onClose={() => navigation.goBack()} />;
}

function AdvancedSettingsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'AdvancedSettings'>) {
  return <AdvancedSettingsScreen onClose={() => navigation.goBack()} />;
}

function ChangeTourRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'ChangeTour'>) {
  return <ChangeTourScreen onClose={() => navigation.goBack()} />;
}

function ArtifactsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'Artifacts'>) {
  return <ArtifactsScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function RideStatusManagementRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'RideStatusManagement'>) {
  const { tour } = useTour();
  if (!tour) return null;
  return (
    <TourFeatureGate feature="rideStatus">
      <RideStatusManagementScreen
        tourId={tour.tourId}
        blockedMessage={rideDayBlockedMessage(tour.tourId)}
        onClose={() => navigation.dispatch(goHomeAction())}
      />
    </TourFeatureGate>
  );
}

function UserOnboardingRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'UserOnboarding'>) {
  const { user } = useAuth();
  const canAssign = user ? hasPermission(user.userRole, Permission.MANAGE_TOUR_USERS) : false;
  // replace (not navigate) so the assignment screen is not stacked on top of the modal
  return (
    <UserOnboardingScreen
      onClose={() => navigation.dispatch(goHomeAction())}
      onAssignToTour={canAssign ? (userId) => navigation.replace('TourUserAssignment', { userId }) : undefined}
    />
  );
}

function UserEnableDisableRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'UserEnableDisable'>) {
  return <UserEnableDisableScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function UserDeleteRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'UserDelete'>) {
  return <UserDeleteScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function UserModifyRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'UserModify'>) {
  return <UserModifyScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function TourManagementRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'TourManagement'>) {
  return <TourManagementScreen readOnly={route.params.readOnly} onClose={() => navigation.dispatch(goHomeAction())} />;
}

function EventsHomeRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'EventsHome'>) {
  return <EventsHomeScreen navigation={navigation} />;
}

function EventDefinitionListRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'EventDefinitionList'>) {
  return <EventDefinitionListScreen navigation={navigation} />;
}

function EventDefinitionEditorRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'EventDefinitionEditor'>) {
  return <EventDefinitionEditorScreen eventId={route.params?.eventId} mode={route.params?.mode} navigation={navigation} />;
}

function OccurrenceManagementRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'OccurrenceManagement'>) {
  return (
    <OccurrenceManagementScreen
      eventId={route.params.eventId}
      occurrenceMissing={route.params.occurrenceMissing}
      navigation={navigation}
    />
  );
}

function PersonalCodesRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'PersonalCodes'>) {
  return <PersonalCodesScreen tourOnly={route.params?.tourOnly} onBack={() => navigation.goBack()} />;
}

function ApplicantsRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'Applicants'>) {
  return <ApplicantsScreen notificationTourId={route.params?.tourId} navigation={navigation} />;
}

function OccurrenceRegistrationsRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'OccurrenceRegistrations'>) {
  return (
    <OccurrenceRegistrationsScreen
      eventId={route.params.eventId}
      occurrenceId={route.params.occurrenceId}
      navigation={navigation}
    />
  );
}

function EventOccurrenceRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'EventOccurrence'>) {
  return (
    <EventOccurrenceTabNavigator
      eventId={route.params.eventId}
      occurrenceId={route.params.occurrenceId}
      initialTab={route.params.initialTab}
      navigation={navigation}
    />
  );
}

function BaggageReconciliationRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'BaggageReconciliation'>) {
  return (
    <BaggageReconciliationScreen
      eventId={route.params.eventId}
      occurrenceId={route.params.occurrenceId}
      navigation={navigation}
    />
  );
}

function RiderProgressRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'RiderProgress'>) {
  return (
    <RiderProgressScreen
      riderId={route.params.riderId}
      eventId={route.params.eventId}
      occurrenceId={route.params.occurrenceId}
      navigation={navigation}
    />
  );
}

function HotelManagementRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'HotelManagement'>) {
  return <HotelManagementScreen navigation={navigation} />;
}

function HotelDefinitionsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'HotelDefinitions'>) {
  return <HotelDefinitionsScreen navigation={navigation} />;
}

function HotelAllocationUploadRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'HotelAllocationUpload'>) {
  return (
    <TourFeatureGate feature="hotelAllocation">
      <HotelAllocationUploadScreen onClose={() => navigation.goBack()} />
    </TourFeatureGate>
  );
}

function HotelAllocationAdjustRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'HotelAllocationAdjust'>) {
  return (
    <TourFeatureGate feature="hotelAllocation">
      <HotelAllocationAdjustScreen
        riderId={route.params.riderId}
        stayDate={route.params.stayDate}
        navigation={navigation}
      />
    </TourFeatureGate>
  );
}

function RiderExitRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'RiderExit'>) {
  return (
    <TourFeatureGate feature="riderExit">
      <RiderExitScreen navigation={navigation} />
    </TourFeatureGate>
  );
}

function TourUserAssignmentRoute({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'TourUserAssignment'>) {
  return <TourUserAssignmentScreen userId={route.params?.userId} navigation={navigation} />;
}

function RiderProfileDefinitionsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'RiderProfileDefinitions'>) {
  return <RiderProfileDefinitionsScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function NotificationsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'Notifications'>) {
  return <NotificationsScreen onClose={() => navigation.goBack()} />;
}

function NotificationAnnounceRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'NotificationAnnounce'>) {
  return <NotificationAnnounceScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function NotificationRulesRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'NotificationRules'>) {
  return <NotificationRulesScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function NotificationRemindersRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'NotificationReminders'>) {
  return <NotificationRemindersScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function PaymentSettingsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'PaymentSettings'>) {
  return <PaymentSettingsScreen onClose={() => navigation.dispatch(goHomeAction())} />;
}

function PaymentsDashboardRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'PaymentsDashboard'>) {
  return (
    <PaymentsDashboardScreen
      onClose={() => navigation.dispatch(goHomeAction())}
      onViewOrders={() => navigation.navigate('PaymentOrders')}
      onViewExceptions={(tourId) => navigation.navigate('PaymentExceptions', { tourId })}
    />
  );
}

function PaymentOrdersRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'PaymentOrders'>) {
  return (
    <PaymentOrdersScreen
      onBack={() => navigation.goBack()}
      onOpenOrder={(tourId, orderId) => navigation.navigate('PaymentOrderDetail', { tourId, orderId })}
    />
  );
}

function PaymentOrderDetailRoute({ navigation, route }: NativeStackScreenProps<AppStackParamList, 'PaymentOrderDetail'>) {
  return (
    <PaymentOrderDetailScreen
      tourId={route.params.tourId}
      orderId={route.params.orderId}
      onBack={() => navigation.goBack()}
    />
  );
}

function PaymentRequestsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'PaymentRequests'>) {
  return (
    <PaymentRequestsScreen
      onClose={() => navigation.dispatch(goHomeAction())}
      onCreate={() => navigation.navigate('PaymentRequestCreate')}
      onOpenOrder={(tourId, orderId) => navigation.navigate('PaymentOrderDetail', { tourId, orderId })}
    />
  );
}

function PaymentRequestCreateRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'PaymentRequestCreate'>) {
  return <PaymentRequestCreateScreen onBack={() => navigation.goBack()} />;
}

function PaymentExceptionsRoute({ navigation, route }: NativeStackScreenProps<AppStackParamList, 'PaymentExceptions'>) {
  const tourId = route.params?.tourId;
  return (
    <PaymentExceptionsScreen
      initialTourId={tourId}
      // Drilled down to from the dashboard, or opened as a module.
      backIcon={tourId ? 'arrow-back' : 'home'}
      onBack={() => (tourId ? navigation.goBack() : navigation.dispatch(goHomeAction()))}
      onOpenOrder={(orderTourId, orderId) => navigation.navigate('PaymentOrderDetail', { tourId: orderTourId, orderId })}
      onOpenBankLine={(uploadId, lineId) => navigation.navigate('BankLines', { uploadId, lineId })}
      onOpenSettlement={(settlementId) => navigation.navigate('SettlementDetail', { settlementId })}
    />
  );
}

function PaymentReconciliationRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'PaymentReconciliation'>) {
  return (
    <ReconciliationScreen
      onClose={() => navigation.dispatch(goHomeAction())}
      onOpen={(route) => navigation.navigate(route)}
    />
  );
}

function SettlementsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'Settlements'>) {
  return (
    <SettlementsScreen
      onBack={() => navigation.goBack()}
      onOpenSettlement={(settlementId) => navigation.navigate('SettlementDetail', { settlementId })}
    />
  );
}

function SettlementDetailRoute({ navigation, route }: NativeStackScreenProps<AppStackParamList, 'SettlementDetail'>) {
  return (
    <SettlementDetailScreen
      settlementId={route.params.settlementId}
      onBack={() => navigation.goBack()}
      onOpenOrder={(tourId, orderId) => navigation.navigate('PaymentOrderDetail', { tourId, orderId })}
    />
  );
}

function BankUploadsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'BankUploads'>) {
  return (
    <BankUploadsScreen
      onBack={() => navigation.goBack()}
      onNewUpload={() => navigation.navigate('BankUpload')}
      onOpenUpload={(uploadId) => navigation.navigate('BankUpload', { uploadId })}
    />
  );
}

function BankUploadRoute({ navigation, route }: NativeStackScreenProps<AppStackParamList, 'BankUpload'>) {
  return (
    <BankUploadScreen
      uploadId={route.params?.uploadId}
      onClose={() => navigation.goBack()}
      // The modal closes into the lines.
      onViewLines={(uploadId) => navigation.replace('BankLines', { uploadId })}
    />
  );
}

function BankLinesRoute({ navigation, route }: NativeStackScreenProps<AppStackParamList, 'BankLines'>) {
  return (
    <BankLinesScreen
      initialUploadId={route.params?.uploadId}
      initialLineId={route.params?.lineId}
      onBack={() => navigation.goBack()}
      onOpenOrder={(tourId, orderId) => navigation.navigate('PaymentOrderDetail', { tourId, orderId })}
      onOpenSettlement={(settlementId) => navigation.navigate('SettlementDetail', { settlementId })}
    />
  );
}

function BankFormatsRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'BankFormats'>) {
  return <BankFormatsScreen onBack={() => navigation.goBack()} />;
}

function ReconciliationReportRoute({ navigation }: NativeStackScreenProps<AppStackParamList, 'ReconciliationReport'>) {
  return <ReconciliationReportScreen onBack={() => navigation.goBack()} />;
}

function AppStack() {
  const { user } = useAuth();
  const { access: payments } = usePaymentsConfig();
  const isAdministrator = user?.userRole === UserRole.ADMINISTRATOR;
  const canManageTours = isAdministrator || user?.userRole === UserRole.SUPER_USER;
  const can = (permission: Permission) => (user ? hasPermission(user.userRole, permission) : false);
  const canViewEvents = can(Permission.EVENT_SCAN)
    || can(Permission.VIEW_DASHBOARD)
    || can(Permission.MANAGE_EVENT_OCCURRENCES);

  return (
    <Stack.Navigator initialRouteName="Home" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="MainTabs">
        {() => (
          <TourFeatureGate feature="rideDay">
            <RideSessionProvider>
              <MainTabNavigator />
            </RideSessionProvider>
          </TourFeatureGate>
        )}
      </Stack.Screen>
      <Stack.Screen
        name="RideInfo"
        component={RideInfoRoute}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen
        name="ChangePassword"
        component={ChangePasswordRoute}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen name="SyncStatus" component={SyncStatusRoute} />
      <Stack.Screen name="Notifications" component={NotificationsRoute} />
      <Stack.Screen
        name="ChangeTour"
        component={ChangeTourRoute}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
      />
      {canUseAdvancedSettings(user?.userRole) && (
        <Stack.Screen name="AdvancedSettings" component={AdvancedSettingsRoute} />
      )}

      {isAdministrator && (
        <Stack.Screen name="Artifacts" component={ArtifactsRoute} />
      )}
      
      {isAdministrator && (
        <Stack.Screen name="RideStatusManagement" component={RideStatusManagementRoute} />
      )}
      {isAdministrator && (
        <Stack.Screen name="UserOnboarding" component={UserOnboardingRoute} />
      )}
      {isAdministrator && (
        <Stack.Screen name="UserEnableDisable" component={UserEnableDisableRoute} />
      )}
      {isAdministrator && (
        <Stack.Screen name="UserDelete" component={UserDeleteRoute} />
      )}
      {isAdministrator && (
        <Stack.Screen name="UserModify" component={UserModifyRoute} />
      )}
      {canManageTours && (
        <Stack.Screen name="TourManagement" component={TourManagementRoute} />
      )}
      {canViewEvents && <Stack.Screen name="EventsHome" component={EventsHomeRoute} />}
      {can(Permission.MANAGE_EVENTS) && (
        <Stack.Screen name="EventDefinitionList" component={EventDefinitionListRoute} />
      )}
      {can(Permission.MANAGE_EVENTS) && (
        <Stack.Screen name="EventDefinitionEditor" component={EventDefinitionEditorRoute} />
      )}
      {can(Permission.MANAGE_EVENT_OCCURRENCES) && (
        <Stack.Screen name="OccurrenceManagement" component={OccurrenceManagementRoute} />
      )}
      {can(Permission.MANAGE_PERSONAL_CODES) && (
        <Stack.Screen name="PersonalCodes" component={PersonalCodesRoute} />
      )}
      {can(Permission.MANAGE_APPLICANTS) && (
        <Stack.Screen name="Applicants" component={ApplicantsRoute} />
      )}
      {can(Permission.MANAGE_EVENT_REGISTRATIONS) && (
        <Stack.Screen name="OccurrenceRegistrations" component={OccurrenceRegistrationsRoute} />
      )}
      {(can(Permission.EVENT_SCAN) || can(Permission.VIEW_DASHBOARD)) && (
        <Stack.Screen name="EventOccurrence" component={EventOccurrenceRoute} />
      )}
      {can(Permission.VIEW_DASHBOARD) && (
        <Stack.Screen name="BaggageReconciliation" component={BaggageReconciliationRoute} />
      )}
      <Stack.Screen name="RiderProgress" component={RiderProgressRoute} />
      {can(Permission.MANAGE_HOTEL_ALLOCATIONS) && (
        <Stack.Screen name="HotelManagement" component={HotelManagementRoute} />
      )}
      {can(Permission.MANAGE_HOTEL_ALLOCATIONS) && (
        <Stack.Screen name="HotelDefinitions" component={HotelDefinitionsRoute} />
      )}
      {can(Permission.MANAGE_HOTEL_ALLOCATIONS) && (
        <Stack.Screen
          name="HotelAllocationUpload"
          component={HotelAllocationUploadRoute}
          options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
      )}
      {can(Permission.MANAGE_HOTEL_ALLOCATIONS) && (
        <Stack.Screen name="HotelAllocationAdjust" component={HotelAllocationAdjustRoute} />
      )}
      {can(Permission.RIDER_EXIT) && <Stack.Screen name="RiderExit" component={RiderExitRoute} />}
      {can(Permission.MANAGE_TOUR_USERS) && (
        <Stack.Screen name="TourUserAssignment" component={TourUserAssignmentRoute} />
      )}
      {can(Permission.RIDER_PROFILE_DEFINITION_MANAGE) && (
        <Stack.Screen name="RiderProfileDefinitions" component={RiderProfileDefinitionsRoute} />
      )}
      {can(Permission.NOTIFICATION_MANAGE) && (
        <Stack.Screen name="NotificationAnnounce" component={NotificationAnnounceRoute} />
      )}
      {can(Permission.NOTIFICATION_MANAGE) && (
        <Stack.Screen name="NotificationRules" component={NotificationRulesRoute} />
      )}
      {can(Permission.NOTIFICATION_MANAGE) && (
        <Stack.Screen name="NotificationReminders" component={NotificationRemindersRoute} />
      )}
      {/* Gated on the permission, not the switch: a screen in use must not vanish. */}
      {payments.view && <Stack.Screen name="PaymentsDashboard" component={PaymentsDashboardRoute} />}
      {payments.view && <Stack.Screen name="PaymentOrders" component={PaymentOrdersRoute} />}
      {payments.view && <Stack.Screen name="PaymentOrderDetail" component={PaymentOrderDetailRoute} />}
      {payments.view && <Stack.Screen name="PaymentExceptions" component={PaymentExceptionsRoute} />}
      {payments.manage && <Stack.Screen name="PaymentRequests" component={PaymentRequestsRoute} />}
      {payments.manage && <Stack.Screen name="PaymentRequestCreate" component={PaymentRequestCreateRoute} />}
      {payments.settings && <Stack.Screen name="PaymentSettings" component={PaymentSettingsRoute} />}
      {payments.reconcile && <Stack.Screen name="PaymentReconciliation" component={PaymentReconciliationRoute} />}
      {payments.reconcile && <Stack.Screen name="Settlements" component={SettlementsRoute} />}
      {payments.reconcile && <Stack.Screen name="SettlementDetail" component={SettlementDetailRoute} />}
      {payments.reconcile && <Stack.Screen name="BankUploads" component={BankUploadsRoute} />}
      {payments.reconcile && (
        <Stack.Screen
          name="BankUpload"
          component={BankUploadRoute}
          options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
      )}
      {payments.reconcile && <Stack.Screen name="BankLines" component={BankLinesRoute} />}
      {payments.reconcile && <Stack.Screen name="BankFormats" component={BankFormatsRoute} />}
      {payments.reconcile && <Stack.Screen name="ReconciliationReport" component={ReconciliationReportRoute} />}
    </Stack.Navigator>
  );
}

export default function AppNavigator() {
  const { width } = useWindowDimensions();
  const { sections, hasHome } = useVisibleModules();
  const showSideNav = Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH && hasHome;

  return (
    <SyncStatusProvider>
      <EventSessionProvider>
        <View style={styles.shell}>
          {showSideNav && <SideNav sections={sections} />}
          <View style={styles.content}>
            <AppStack />
          </View>
        </View>
      </EventSessionProvider>
    </SyncStatusProvider>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    flexDirection: 'row',
  },
  content: {
    flex: 1,
  },
});
