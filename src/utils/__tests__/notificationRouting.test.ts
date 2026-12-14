import { describe, expect, it } from '@jest/globals';
import { getNotificationNavigationTarget, isAllowedNotificationTargetScreen } from '../notificationRouting';

describe('notificationRouting', () => {
  it('accepts only allowed screens', () => {
    expect(isAllowedNotificationTargetScreen('NOTIFICATIONS')).toBe(true);
    expect(isAllowedNotificationTargetScreen('DASHBOARD')).toBe(true);
    expect(isAllowedNotificationTargetScreen('UNKNOWN')).toBe(false);
  });

  it('falls back to inbox for unknown screens', () => {
    expect(getNotificationNavigationTarget({ screen: 'unknown' })).toEqual({
      route: 'Notifications',
      params: undefined,
    });
  });

  it('maps known screens to app routes', () => {
    expect(getNotificationNavigationTarget({ screen: 'DASHBOARD' })).toEqual({
      route: 'MainTabs',
      params: undefined,
    });
    expect(getNotificationNavigationTarget({ screen: 'EVENTS_HOME' })).toEqual({
      route: 'EventsHome',
      params: undefined,
    });
  });

  it('opens the applicants of the notified tour', () => {
    expect(getNotificationNavigationTarget({ screen: 'Applicants', payload: { tourId: 'TOT-2027' } })).toEqual({
      route: 'Applicants',
      params: { tourId: 'TOT-2027' },
    });
    expect(getNotificationNavigationTarget({ screen: 'Applicants' })).toEqual({
      route: 'Applicants',
      params: undefined,
    });
  });

  it('reads the values of target.params, as the backend sends them', () => {
    const target = { screen: 'Applicants', params: { tourId: 'TOT-2027' } };
    expect(getNotificationNavigationTarget({ screen: target.screen, payload: { target } })).toEqual({
      route: 'Applicants',
      params: { tourId: 'TOT-2027' },
    });
  });

  it('opens a payment order when both IDs are given', () => {
    const open = (params: Record<string, string>) => getNotificationNavigationTarget({
      screen: 'PaymentOrderDetail',
      payload: { target: { params } },
    });
    expect(open({ tourId: 'TOT-2027', orderId: 'ord_1' })).toEqual({
      route: 'PaymentOrderDetail',
      params: { tourId: 'TOT-2027', orderId: 'ord_1' },
    });
    expect(open({ tourId: 'TOT-2027' })).toEqual({ route: 'Notifications', params: undefined });
  });

  it('opens payment exceptions, for the tour when one is named', () => {
    expect(getNotificationNavigationTarget({ screen: 'PaymentExceptions', payload: { tourId: 'TOT-2027' } })).toEqual({
      route: 'PaymentExceptions',
      params: { tourId: 'TOT-2027' },
    });
    expect(getNotificationNavigationTarget({ screen: 'PaymentExceptions' })).toEqual({
      route: 'PaymentExceptions',
      params: undefined,
    });
  });

  it('opens the notified bank upload, or the upload list', () => {
    expect(getNotificationNavigationTarget({
      screen: 'BankUploads',
      payload: { target: { params: { uploadId: 'upl_1' } } },
    })).toEqual({ route: 'BankUpload', params: { uploadId: 'upl_1' } });
    expect(getNotificationNavigationTarget({ screen: 'BankUploads' })).toEqual({
      route: 'BankUploads',
      params: undefined,
    });
  });

  it('maps backend compatibility aliases', () => {
    expect(getNotificationNavigationTarget({ screen: 'RideStatus' })).toEqual({
      route: 'MainTabs',
      params: undefined,
    });
    expect(getNotificationNavigationTarget({ screen: 'EVENTS' })).toEqual({
      route: 'EventsHome',
      params: undefined,
    });
  });
});
