import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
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
  const originalBanner = process.env.EXPO_PUBLIC_ENV_BANNER;

  beforeEach(() => {
    constants.expoConfig = { extra: {} };
    delete process.env.EXPO_PUBLIC_ENV_BANNER;
  });

  afterAll(() => {
    if (originalBanner === undefined) delete process.env.EXPO_PUBLIC_ENV_BANNER;
    else process.env.EXPO_PUBLIC_ENV_BANNER = originalBanner;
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

  it('hides the strip in Dev and Test when EXPO_PUBLIC_ENV_BANNER is off, ignoring case and spaces', () => {
    for (const value of ['off', 'OFF', ' Off ']) {
      process.env.EXPO_PUBLIC_ENV_BANNER = value;
      setVariant('dev');
      expect(getEnvBannerLabel()).toBeNull();
      setVariant('test');
      expect(getEnvBannerLabel()).toBeNull();
    }
  });

  it('keeps the strip on when EXPO_PUBLIC_ENV_BANNER is empty or any other value', () => {
    for (const value of ['', 'on', 'false', '0']) {
      process.env.EXPO_PUBLIC_ENV_BANNER = value;
      setVariant('dev');
      expect(getEnvBannerLabel()).toBe('DEV');
      setVariant('test');
      expect(getEnvBannerLabel()).toBe('TEST');
    }
  });

  it('shows no strip in Production whatever EXPO_PUBLIC_ENV_BANNER says', () => {
    setVariant('production');
    process.env.EXPO_PUBLIC_ENV_BANNER = 'on';
    expect(getEnvBannerLabel()).toBeNull();
  });
});
