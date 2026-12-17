import { ConfigContext, ExpoConfig } from 'expo/config';

type Variant = 'dev' | 'test' | 'production';

const VARIANTS: Record<Variant, { id: string; name: string; scheme: string; icon: string; adaptiveIcon: string }> = {
  dev: {
    id: 'com.tourmgmt.app.dev',
    name: 'Tour Mgmt (Dev)',
    scheme: 'tour-mgmt-app-dev',
    icon: './assets/icon-dev.png',
    adaptiveIcon: './assets/adaptive-icon-dev.png',
  },
  test: {
    id: 'com.tourmgmt.app.test',
    name: 'Tour Mgmt (Test)',
    scheme: 'tour-mgmt-app-test',
    icon: './assets/icon-test.png',
    adaptiveIcon: './assets/adaptive-icon-test.png',
  },
  production: {
    id: 'com.tourmgmt.app',
    name: 'Tour Mgmt',
    scheme: 'tour-mgmt-app',
    icon: './assets/icon.png',
    adaptiveIcon: './assets/adaptive-icon.png',
  },
};

// dev when unset or empty; Production must be asked for explicitly. Unknown values fail.
const raw = (process.env.APP_VARIANT ?? '').trim() || 'dev';
if (!Object.prototype.hasOwnProperty.call(VARIANTS, raw)) {
  throw new Error(`Unknown APP_VARIANT "${raw}"; expected dev, test or production`);
}
const VARIANT = raw as Variant;
const V = VARIANTS[VARIANT];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  slug: config.slug ?? 'tour-mgmt-app',
  name: V.name,
  scheme: V.scheme,
  icon: V.icon,
  ios: {
    ...config.ios,
    bundleIdentifier: V.id,
  },
  android: {
    ...config.android,
    package: V.id,
    adaptiveIcon: {
      ...config.android?.adaptiveIcon,
      foregroundImage: V.adaptiveIcon,
    },
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
  extra: {
    ...config.extra,
    appVariant: VARIANT,
  },
});
