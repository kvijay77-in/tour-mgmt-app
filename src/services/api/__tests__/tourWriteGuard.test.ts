import { afterEach, describe, expect, it } from '@jest/globals';
import { blockedWriteMessage, readOnlyTourMessage, setReadOnlyTour } from '../tourWriteGuard';

describe('tourWriteGuard', () => {
  afterEach(() => setReadOnlyTour(null));

  it('allows everything when no tour is read-only', () => {
    expect(blockedWriteMessage('POST', '/v1/tours/TOT-2025/checkins')).toBeNull();
    expect(readOnlyTourMessage('TOT-2025')).toBeNull();
  });

  describe('with a read-only tour', () => {
    const readOnly = () => setReadOnlyTour({ tourId: 'TOT-2025', status: 'COMPLETED' });

    it('blocks writes under the tour path', () => {
      readOnly();
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2025/checkins')).toMatch(/read-only/);
      expect(blockedWriteMessage('PUT', '/v1/tours/TOT-2025/hotels/H1')).toMatch(/read-only/);
      expect(blockedWriteMessage('DELETE', '/v1/tours/TOT-2025/events/E1?x=1')).toMatch(/read-only/);
    });

    it('allows reads, other tours and tour administration', () => {
      readOnly();
      expect(blockedWriteMessage('GET', '/v1/tours/TOT-2025/checkins')).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2026/checkins')).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-20250/checkins')).toBeNull();
      expect(blockedWriteMessage('PUT', '/v1/tours', { tourId: 'TOT-2025' })).toBeNull();
      expect(blockedWriteMessage('PUT', '/v1/tours/TOT-2025/provision')).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2025/archive')).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/notifications/devices', { tourId: 'TOT-2025' })).toBeNull();
    });

    it('blocks notifications sent for the read-only tour', () => {
      readOnly();
      expect(blockedWriteMessage('POST', '/v1/notifications', { tourId: 'TOT-2025' })).toMatch(/read-only/);
      expect(blockedWriteMessage('POST', '/v1/notifications/reminders', { tourId: 'TOT-2025' })).toMatch(/read-only/);
      expect(blockedWriteMessage('POST', '/v1/notifications', { tourId: 'TOT-2026' })).toBeNull();
    });

    it('blocks local capture for the read-only tour only', () => {
      readOnly();
      expect(readOnlyTourMessage('TOT-2025')).toMatch(/completed/);
      expect(readOnlyTourMessage('TOT-2026')).toBeNull();
    });
  });

  describe('applicant registration', () => {
    const records = '/v1/tours/TOT-2027/events/EVT-REG/occurrences/EVT-REG%232026-12-01%231/records';
    const reminder = { tourId: 'TOT-2027', reminderType: 'APPLICANT_ACTIVITY' };

    it('allows event writes on a provisioned planning tour only', () => {
      setReadOnlyTour({ tourId: 'TOT-2027', status: 'PLANNING', provisionedAt: '2026-11-01T00:00:00Z' });
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2027/events')).toBeNull();
      expect(blockedWriteMessage('PUT', '/v1/tours/TOT-2027/events/EVT-REG')).toBeNull();
      expect(blockedWriteMessage('POST', records)).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/notifications/reminders', reminder)).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2027/checkins')).toMatch(/read-only/);
      expect(blockedWriteMessage('PUT', '/v1/tours/TOT-2027/hotels/H1')).toMatch(/read-only/);
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2027/eventsX')).toMatch(/read-only/);
      expect(blockedWriteMessage('POST', '/v1/notifications', { tourId: 'TOT-2027' })).toMatch(/read-only/);
    });

    it('blocks event writes before the tour is provisioned', () => {
      setReadOnlyTour({ tourId: 'TOT-2027', status: 'PLANNING' });
      expect(blockedWriteMessage('POST', records)).toMatch(/read-only/);
      expect(blockedWriteMessage('POST', '/v1/notifications/reminders', reminder)).toMatch(/read-only/);
    });

    it('keeps a completed tour fully read-only', () => {
      setReadOnlyTour({ tourId: 'TOT-2027', status: 'COMPLETED', provisionedAt: '2026-11-01T00:00:00Z' });
      expect(blockedWriteMessage('POST', records)).toMatch(/read-only/);
    });
  });
});
