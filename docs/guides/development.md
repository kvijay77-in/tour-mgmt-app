# Development guide

_Last updated: 2026-12-22_

Install Node.js and npm, then run `npm ci` from the repository root to use the checked-in lockfile. Copy `.env.example` to `.env` for local fallback configuration, then run `make env-local AWS_PROFILE=<dev>` to write the dev backend values into `.env.local` (`ENV=test` for the test backend); see [configuration](configuration.md). `.env.local` overrides `.env`; restart Expo with `--clear` after changing either. Never commit `.env`, populated EAS environment files or organizer credentials.

Use `npm start` to launch Expo interactively, `npm run android` or `npm run ios` for development clients, and `npm run web` for browser development. The app uses Expo native capabilities; test camera and offline behavior on a device/development build rather than assuming browser or Expo Go support. `EXPO_PUBLIC_USE_MOCK_DATA=true` enables synthetic data for local UI work. Local config defaults to the Dev app identity (`APP_VARIANT` unset means `dev`, with an orange DEV strip); use `APP_VARIANT=test` or `APP_VARIANT=production` to inspect the other identities. An unknown value such as `prod` fails the config. The `development`, `localpreview` and `development-store` profiles build the Dev identity with the EAS environment `development`; `test` uses `preview` and `production` uses `production`. See [app variants](../design/app-variants-and-environments.md).

`make` lists the developer shortcuts: checks (`make check` runs lint, typecheck and tests), local runs (`make start`, `make android`, `make prebuild-android`), backend values (`make env-local`, `make eas-sync`, `make eas-google-services`), Dev builds (`make build-dev`, `make build-dev-store`, `make build-local-apk`) and web hosting (`make web-infra`, `make web-info`, `make web-publish`). To take screenshots without the DEV or TEST strip, run `make start BANNER=off`; it sets `EXPO_PUBLIC_ENV_BANNER=off` for that run only.

Before shipping changes, run `npm run lint`, `npm run typecheck` and `npm test`. Tests use Jest under `src/**/__tests__/`; edit only tests relevant to the code changed. The code uses React Native components, StyleSheet styling, hooks, typed API services and the centralized logger. See [project structure](project-structure.md) and the [design index](../design/README.md).

Backend responses and permissions are defined by [tour-data-api](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md); do not provision local copies of its resources. For build profiles and tester distribution, see [release](release.md).

To list what exists for an environment's web hosting (resource name, type and ARN of the stack resources and the shared GitHub OIDC providers, plus the `SiteUrl`), run `make web-info ENV=<dev|test|prod> AWS_PROFILE=<profile>` with `WEB_AWS_ACCOUNT_ID` set in `.env.web.<env>.local`. It is read-only and needs a valid AWS login (`aws sso login --profile <profile>`). See [Web info](deployment.md#web-info-check-what-exists).

Use the following commands to test local build with Notification feature.

```bash
# Set environment variables for test build
export APP_VARIANT=test GOOGLE_SERVICES_JSON=./google-services.json

# Prebuild and run on Android device/emulator
npx expo prebuild --clean -p android
npx expo run:android

# Alternate to running on Android device/emulator
npx expo start --localhost
```
> Then use 'a' option for running on an Android device and 'w' option for running in the web browser.