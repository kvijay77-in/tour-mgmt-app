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

/**
 * Label of the environment strip, or null when no strip is shown: always in
 * Production, and in Dev/Test when EXPO_PUBLIC_ENV_BANNER is `off` (for clean
 * screenshots). Any other value keeps the strip on.
 */
export function getEnvBannerLabel(): 'DEV' | 'TEST' | null {
  const v = getAppVariant();
  if (v === 'production') return null;
  if (process.env.EXPO_PUBLIC_ENV_BANNER?.trim().toLowerCase() === 'off') return null;
  return v === 'test' ? 'TEST' : 'DEV';
}
