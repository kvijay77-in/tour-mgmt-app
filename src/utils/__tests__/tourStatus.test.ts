import { describe, expect, it } from '@jest/globals';
import { TourStatus } from '../../types/models';
import { tourStatusActions } from '../tourStatus';

const targets = (status: TourStatus, provisionedAt?: string) =>
  tourStatusActions({ status, provisionedAt }).map((action) => action.status);

describe('tourStatusActions', () => {
  it('opens registration only for a provisioned planning tour', () => {
    expect(targets(TourStatus.PLANNING, '2026-11-01T00:00:00Z')).toEqual([TourStatus.OPEN, TourStatus.CANCELLED]);
    expect(targets(TourStatus.PLANNING)).toEqual([TourStatus.CANCELLED]);
  });

  it('offers the next steps for open and active tours', () => {
    expect(targets(TourStatus.OPEN)).toEqual([TourStatus.ACTIVE, TourStatus.PLANNING, TourStatus.CANCELLED]);
    expect(targets(TourStatus.ACTIVE)).toEqual([TourStatus.COMPLETED, TourStatus.CANCELLED]);
  });

  it.each([TourStatus.PROVISIONING, TourStatus.COMPLETED, TourStatus.ARCHIVED, TourStatus.CANCELLED])(
    'offers no change from %s',
    (status) => {
      expect(targets(status)).toEqual([]);
    },
  );
});
