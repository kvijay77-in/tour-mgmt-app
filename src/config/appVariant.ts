/**
 * The build's app variant (dev, test or production), from app.config.ts `extra.appVariant`.
 * See docs/design/app-variants-and-environments.md.
 */

import Constants from 'expo-constants';

export type AppVariant = 'dev' | 'test' | 'production';

export function getAppVariant(): AppVariant {
  const v = Constants.expoConfig?.extra?.appVariant;
  return v === 'test' || v === 'production' ? v : 'dev';
}

/** Label of the environment strip, or null for Production. */
export function getEnvBannerLabel(): 'DEV' | 'TEST' | null {
  const v = getAppVariant();
  if (v === 'production') return null;
  return v === 'test' ? 'TEST' : 'DEV';
}
