import { afterEach, describe, expect, it } from '@jest/globals';
import {
  blockedWriteMessage,
  readOnlyTourMessage,
  rideDayBlockedMessage,
  setGuardedTour,
} from '../tourWriteGuard';

const TOUR = 'TOT-2027';
const BASE = `/v1/tours/${TOUR}`;
const PROVISIONED = '2026-11-01T00:00:00Z';
const RECORDS = `${BASE}/events/EVT-REG/occurrences/EVT-REG%232026-12-01%231/records`;
const APPLICANT_REMINDER = { tourId: TOUR, reminderType: 'APPLICANT_ACTIVITY' };

const RIDE_DAY: [string, string][] = [
  ['POST', `${BASE}/checkins`],
  ['POST', `${BASE}/rides/RIDE001/checkins/C1/cancel`],
  ['POST', `${BASE}/rides/open`],
  ['POST', `${BASE}/rides/start`],
  ['POST', `${BASE}/rides/RIDE001/close`],
  ['POST', `${BASE}/rides/RIDE001/stages/1/pitstop/open`],
  ['POST', `${BASE}/rides/RIDE001/stages/1/pitstop/close`],
  ['POST', `${BASE}/riders/R1/exit`],
  ['POST', `${BASE}/riders/R1/exit/cancel`],
  ['POST', `${BASE}/riders/R1/baggage/release`],
];

const PREPARATION_WRITES: [string, string][] = [
  ['POST', `${BASE}/rides`],
  ['PUT', `${BASE}/rides/RIDE001`],
  ['POST', `${BASE}/events`],
  ['POST', RECORDS],
  ['POST', `${RECORDS}/REC1/cancel`],
  ['POST', `${BASE}/hotels`],
  ['PUT', `${BASE}/hotelstays/2026-12-20/R1`],
  ['POST', `${BASE}/users`],
  ['POST', `${BASE}/artifacts/presign`],
  ['DELETE', `${BASE}/rides/RIDE001/artifacts/ROUTE`],
];

describe('tourWriteGuard', () => {
  afterEach(() => setGuardedTour(null));

  it('allows everything when no tour is guarded', () => {
    for (const [method, path] of [...RIDE_DAY, ...PREPARATION_WRITES]) {
      expect(blockedWriteMessage(method, path)).toBeNull();
    }
    expect(readOnlyTourMessage(TOUR)).toBeNull();
    expect(rideDayBlockedMessage(TOUR)).toBeNull();
  });

  describe.each([
    ['OPEN', { tourId: TOUR, status: 'OPEN', provisionedAt: PROVISIONED }],
    ['provisioned PLANNING', { tourId: TOUR, status: 'PLANNING', provisionedAt: PROVISIONED }],
  ])('on an %s tour', (_label, tour) => {
    it.each(RIDE_DAY)('blocks the ride-day action %s %s', (method, path) => {
      setGuardedTour(tour);
      expect(blockedWriteMessage(method, path)).toMatch(/once the tour is active/);
    });

    it.each(PREPARATION_WRITES)('allows %s %s', (method, path) => {
      setGuardedTour(tour);
      expect(blockedWriteMessage(method, path)).toBeNull();
    });

    it('allows announcements and event capture, but not check-in capture', () => {
      setGuardedTour(tour);
      expect(blockedWriteMessage('POST', '/v1/notifications', { tourId: TOUR })).toBeNull();
      expect(readOnlyTourMessage(TOUR)).toBeNull();
      expect(rideDayBlockedMessage(TOUR)).toMatch(/once the tour is active/);
      expect(rideDayBlockedMessage('TOT-2026')).toBeNull();
    });
  });

  it('sends applicant reminders on an OPEN tour only', () => {
    setGuardedTour({ tourId: TOUR, status: 'OPEN', provisionedAt: PROVISIONED });
    expect(blockedWriteMessage('POST', '/v1/notifications/reminders', APPLICANT_REMINDER)).toBeNull();
    setGuardedTour({ tourId: TOUR, status: 'PLANNING', provisionedAt: PROVISIONED });
    expect(blockedWriteMessage('POST', '/v1/notifications/reminders', APPLICANT_REMINDER)).toMatch(/open/);
  });

  it('allows only ride definitions on an unprovisioned PLANNING tour', () => {
    setGuardedTour({ tourId: TOUR, status: 'PLANNING' });
    expect(blockedWriteMessage('POST', `${BASE}/rides`)).toBeNull();
    expect(blockedWriteMessage('PUT', `${BASE}/rides/RIDE001`)).toBeNull();
    expect(blockedWriteMessage('POST', `${BASE}/rides/open`)).toMatch(/read-only/);
    expect(blockedWriteMessage('POST', RECORDS)).toMatch(/read-only/);
    expect(blockedWriteMessage('POST', '/v1/notifications/reminders', APPLICANT_REMINDER)).toMatch(/read-only/);
  });

  describe('with a read-only tour', () => {
    const readOnly = () => setGuardedTour({ tourId: TOUR, status: 'COMPLETED', provisionedAt: PROVISIONED });

    it.each([...RIDE_DAY, ...PREPARATION_WRITES])('blocks %s %s', (method, path) => {
      readOnly();
      expect(blockedWriteMessage(method, `${path}?x=1`)).toMatch(/read-only/);
    });

    it('allows reads, other tours and tour administration', () => {
      readOnly();
      expect(blockedWriteMessage('GET', `${BASE}/checkins`)).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/tours/TOT-2026/checkins')).toBeNull();
      expect(blockedWriteMessage('POST', `/v1/tours/${TOUR}0/checkins`)).toBeNull();
      expect(blockedWriteMessage('PUT', '/v1/tours', { tourId: TOUR })).toBeNull();
      expect(blockedWriteMessage('PUT', `${BASE}/provision`)).toBeNull();
      expect(blockedWriteMessage('POST', `${BASE}/archive`)).toBeNull();
      expect(blockedWriteMessage('POST', '/v1/notifications/devices', { tourId: TOUR })).toBeNull();
    });

    it('blocks notifications and local capture for that tour only', () => {
      readOnly();
      expect(blockedWriteMessage('POST', '/v1/notifications', { tourId: TOUR })).toMatch(/read-only/);
      expect(blockedWriteMessage('POST', '/v1/notifications', { tourId: 'TOT-2026' })).toBeNull();
      expect(readOnlyTourMessage(TOUR)).toMatch(/completed/);
      expect(rideDayBlockedMessage(TOUR)).toMatch(/completed/);
      expect(readOnlyTourMessage('TOT-2026')).toBeNull();
    });
  });
});
