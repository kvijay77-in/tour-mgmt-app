import { describe, expect, it } from '@jest/globals';
import {
  effectAllowsOptOut,
  effectsForScope,
  isApplicantEvent,
  isStaffOnlyEffect,
  scopeOf,
  toActivityExtensions,
  validateActivityExtensions,
} from '../eventEffects';
import { ApplicantStatus, EventActivity } from '../../types/models';

const activity = (activityId: string, patch: Partial<EventActivity> = {}): EventActivity => ({
  activityId,
  name: activityId,
  sequenceNo: 1,
  enabled: true,
  mandatory: false,
  allowedTypeCodes: [],
  allowOptOut: false,
  prerequisiteActivityIds: [],
  restrictToAssignedUsers: false,
  variantOptions: [],
  notes: '',
  ...patch,
});

const DATES = { startDate: '2026-12-01', endDate: '2027-01-31' };

describe('eventEffects', () => {
  it('defaults the scope to tour riders', () => {
    expect(scopeOf({})).toBe('TOUR_RIDER');
    expect(isApplicantEvent({ participantScope: 'APPLICANT' })).toBe(true);
  });

  it('offers participant-changing effects only to applicant events', () => {
    expect(effectsForScope('TOUR_RIDER')).toEqual(['NONE', 'CAPTURE_INPUT']);
    expect(effectsForScope('APPLICANT')).toHaveLength(6);
  });

  it('knows the staff-only and opt-out effects', () => {
    expect(isStaffOnlyEffect('SET_STATUS')).toBe(true);
    expect(isStaffOnlyEffect('WITHDRAW_PARTICIPANT')).toBe(false);
    expect(effectAllowsOptOut(undefined)).toBe(true);
    expect(effectAllowsOptOut('ALLOCATE_RIDER_ID')).toBe(false);
  });
});

describe('toActivityExtensions', () => {
  it('drops applicant-only settings on tour-rider events', () => {
    expect(toActivityExtensions(activity('ACT-001', {
      effect: 'SET_STATUS',
      decisionOptions: [{ value: 'OK', label: 'OK', targetStatus: ApplicantStatus.CONFIRMED }],
      eligibleStatuses: [ApplicantStatus.CONFIRMED],
      notifyOnRecordRuleId: 'RULE',
      opensOn: ' 2026-12-02 ',
    }), 'TOUR_RIDER')).toEqual({ opensOn: '2026-12-02' });
  });

  it('sends only the attributes of each input type', () => {
    const result = toActivityExtensions(activity('ACT-001', {
      effect: 'CAPTURE_INPUT',
      inputFields: [{ key: 'size ', label: 'Size', type: 'BOOLEAN', required: true, options: [], maxLength: 5 }],
    }), 'APPLICANT');
    expect(result.inputFields).toEqual([{ key: 'size', label: 'Size', type: 'BOOLEAN', required: true }]);
  });
});

describe('validateActivityExtensions', () => {
  it('accepts a valid applicant flow', () => {
    expect(validateActivityExtensions([
      activity('ACT-001', { effect: 'CREATE_PARTICIPANT' }),
      activity('ACT-002', {
        effect: 'SET_STATUS',
        decisionOptions: [{ value: 'CONFIRM', label: 'Confirm', targetStatus: ApplicantStatus.CONFIRMED }],
        opensOn: '2026-12-05',
      }),
    ], 'APPLICANT', DATES)).toEqual({});
  });

  it('requires a single first pre-registration activity', () => {
    const errors = validateActivityExtensions([
      activity('ACT-001'),
      activity('ACT-002', { effect: 'CREATE_PARTICIPANT' }),
    ], 'APPLICANT', DATES);
    expect(errors['ACT-002.effect']).toMatch(/must be first/);
  });

  it('reports missing options, missing inputs and windows outside the event', () => {
    const errors = validateActivityExtensions([
      activity('ACT-001', { effect: 'SET_STATUS', closesOn: '2027-02-01' }),
      activity('ACT-002', { effect: 'CAPTURE_INPUT' }),
      activity('ACT-003', {
        inputFields: [{ key: 'mate', label: 'Room-mate', type: 'PARTICIPANT_REF', required: false }],
      }),
    ], 'APPLICANT', DATES);
    expect(Object.keys(errors).sort()).toEqual([
      'ACT-001.decisionOptions', 'ACT-001.window', 'ACT-002.inputFields', 'ACT-003.inputFields',
    ]);
  });
});
