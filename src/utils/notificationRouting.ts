import { AppStackParamList } from '../types/navigation';

export type NotificationTargetScreen =
  | 'NOTIFICATIONS'
  | 'DASHBOARD'
  | 'RIDE_INFO'
  | 'EVENTS_HOME'
  | 'HOTEL_MANAGEMENT'
  | 'APPLICANTS'
  | 'PAYMENT_ORDER_DETAIL'
  | 'PAYMENT_EXCEPTIONS'
  | 'BANK_UPLOADS';

const ALLOWED_TARGET_SCREENS: NotificationTargetScreen[] = [
  'NOTIFICATIONS',
  'DASHBOARD',
  'RIDE_INFO',
  'EVENTS_HOME',
  'HOTEL_MANAGEMENT',
  'APPLICANTS',
  'PAYMENT_ORDER_DETAIL',
  'PAYMENT_EXCEPTIONS',
  'BANK_UPLOADS',
];

const TARGET_SCREEN_ALIASES: Record<string, NotificationTargetScreen> = {
  RIDESTATUS: 'DASHBOARD',
  RIDE_STATUS: 'DASHBOARD',
  RIDEINFO: 'RIDE_INFO',
  EVENTSHOME: 'EVENTS_HOME',
  EVENTS: 'EVENTS_HOME',
  HOTELMANAGEMENT: 'HOTEL_MANAGEMENT',
  PAYMENTORDERDETAIL: 'PAYMENT_ORDER_DETAIL',
  PAYMENTEXCEPTIONS: 'PAYMENT_EXCEPTIONS',
  BANKUPLOADS: 'BANK_UPLOADS',
};

export function isAllowedNotificationTargetScreen(screen: string): screen is NotificationTargetScreen {
  return ALLOWED_TARGET_SCREENS.includes(screen as NotificationTargetScreen);
}

export type NotificationNavigationTarget = {
  [K in keyof AppStackParamList]: { route: K; params: AppStackParamList[K] };
}[keyof AppStackParamList];

/**
 * The ID values of a notification: the backend sends them in `target.params`
 * (inbox items and push data); values at the top level still count.
 */
function targetParam(payload: Record<string, unknown> | undefined, key: string): string | undefined {
  const target = payload?.target as { params?: Record<string, unknown> } | undefined;
  const value = target?.params?.[key] ?? payload?.[key];
  return typeof value === 'string' && value ? value : undefined;
}

export function getNotificationNavigationTarget(params: {
  screen?: string;
  payload?: Record<string, unknown>;
}): NotificationNavigationTarget {
  const normalizedScreen = params.screen?.trim().toUpperCase();
  const resolvedScreen = normalizedScreen
    ? (TARGET_SCREEN_ALIASES[normalizedScreen] ?? normalizedScreen)
    : undefined;
  if (!resolvedScreen || !isAllowedNotificationTargetScreen(resolvedScreen)) {
    return { route: 'Notifications', params: undefined };
  }

  switch (resolvedScreen) {
    case 'NOTIFICATIONS':
      return { route: 'Notifications', params: undefined };
    case 'DASHBOARD':
      return { route: 'MainTabs', params: undefined };
    case 'EVENTS_HOME':
      return { route: 'EventsHome', params: undefined };
    case 'HOTEL_MANAGEMENT':
      return { route: 'HotelManagement', params: undefined };
    case 'APPLICANTS': {
      const tourId = targetParam(params.payload, 'tourId');
      return { route: 'Applicants', params: tourId ? { tourId } : undefined };
    }
    case 'PAYMENT_ORDER_DETAIL': {
      const tourId = targetParam(params.payload, 'tourId');
      const orderId = targetParam(params.payload, 'orderId');
      return tourId && orderId
        ? { route: 'PaymentOrderDetail', params: { tourId, orderId } }
        : { route: 'Notifications', params: undefined };
    }
    case 'PAYMENT_EXCEPTIONS': {
      const tourId = targetParam(params.payload, 'tourId');
      return { route: 'PaymentExceptions', params: tourId ? { tourId } : undefined };
    }
    case 'BANK_UPLOADS': {
      const uploadId = targetParam(params.payload, 'uploadId');
      return uploadId
        ? { route: 'BankUpload', params: { uploadId } }
        : { route: 'BankUploads', params: undefined };
    }
    case 'RIDE_INFO': {
      const ride = params.payload?.ride;
      if (ride && typeof ride === 'object') {
        return { route: 'RideInfo', params: { ride: ride as AppStackParamList['RideInfo']['ride'] } };
      }
      return { route: 'Notifications', params: undefined };
    }
    default:
      return { route: 'Notifications', params: undefined };
  }
}
