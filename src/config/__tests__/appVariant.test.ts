import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import Constants from 'expo-constants';
import { getAppVariant, getEnvBannerLabel } from '../appVariant';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: {} } },
}));

type MutableConstants = { expoConfig: { extra?: Record<string, unknown> } | null };
const constants = Constants as unknown as MutableConstants;

function setVariant(appVariant: unknown) {
  constants.expoConfig = { extra: { appVariant } };
}

describe('appVariant', () => {
  beforeEach(() => {
    constants.expoConfig = { extra: {} };
  });

  it('reads dev, test and production from extra.appVariant', () => {
    setVariant('dev');
    expect(getAppVariant()).toBe('dev');
    setVariant('test');
    expect(getAppVariant()).toBe('test');
    setVariant('production');
    expect(getAppVariant()).toBe('production');
  });

  it('falls back to dev when the variant is missing or unknown', () => {
    expect(getAppVariant()).toBe('dev');
    setVariant('prod');
    expect(getAppVariant()).toBe('dev');
    constants.expoConfig = null;
    expect(getAppVariant()).toBe('dev');
  });

  it('labels the environment strip DEV or TEST, and none for Production', () => {
    setVariant('dev');
    expect(getEnvBannerLabel()).toBe('DEV');
    setVariant('test');
    expect(getEnvBannerLabel()).toBe('TEST');
    setVariant('production');
    expect(getEnvBannerLabel()).toBeNull();
  });
});
