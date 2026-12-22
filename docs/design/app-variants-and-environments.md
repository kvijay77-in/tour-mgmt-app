# App variants and environments

_Last updated: 2026-12-17_

This design defines three independently installable apps built from the same code: Dev, Test and Production. `APP_VARIANT` is selected at build time; it does not add an in-app environment switch. Each app uses its own backend: Dev the dev backend, Test the test backend, Production the prod backend, except for the narrowly scoped store-reviewer route in Production, which uses the test backend.

> **Change note, 2026-12-17.** The variants were Test (`com.tourmgmt.app.dev`, dev backend) and Production. They are now Dev, Test and Production. The existing `com.tourmgmt.app.dev` store records stay with the Dev app; Test gets a new identity, `com.tourmgmt.app.test`, and the new test backend. The Production reviewer route moved from the dev to the test backend. `APP_VARIANT` now defaults to `dev` instead of Production.

## App identities

| Variant | `APP_VARIANT` | iOS bundle ID / Android package | Display name | URL scheme | Backend | Strip |
| --- | --- | --- | --- | --- | --- | --- |
| Dev | `dev` (default) | `com.tourmgmt.app.dev` | Tour Mgmt (Dev) | `tour-mgmt-app-dev` | Dev; no reviewer routing | DEV, orange |
| Test | `test` | `com.tourmgmt.app.test` | Tour Mgmt (Test) | `tour-mgmt-app-test` | Test; no reviewer routing | TEST, red |
| Production | `production` | `com.tourmgmt.app` | Tour Mgmt | `tour-mgmt-app` | Production; the configured store-reviewer username uses Test | none |

| Variant | Purpose | Builds | EAS environment | Web |
| --- | --- | --- | --- | --- |
| Dev | Development, prototyping, ad hoc external trials | Manual, from a developer machine (`development`, `development-store`, `localpreview`) | `development` | Manual, `tour-mgmt-web-dev` |
| Test | User testing before a Production release | GitHub Actions on `develop` (`test`, `adhoc`) | `preview` | GitHub Actions on `develop`, `tour-mgmt-web-test` |
| Production | Production | GitHub Actions on `main` (`production`) | `production` | GitHub Actions on `main`, `tour-mgmt-web-prod` |

The Dev and Test icon files currently copy the Test placeholder icons; replace them with artwork carrying a clear **DEV** or **TEST** ribbon before wider distribution.

## Decisions

| ID | Decision |
| --- | --- |
| D1 | Keep one codebase and publish three separately installed apps: Dev, Test and Production. |
| D2 | Production defaults to the Production Cognito pool and API. The Test app is built only with Test Cognito/API values, and the Dev app only with Dev values. |
| D3 | Sharing the Dev or Test pool among that variant's apps and approved testers is acceptable; each backend remains the authority for access control. |
| D4 | Create the app-reviewer account administratively in the **Test** pool and assign the required review role there. In the Dev and Test apps the reviewer signs in as a normal user against that app's own backend. |
| D5 | Rider sign-up in the Production experience always targets the primary Production pool. |
| D6 | Rider testers can self-sign-up in the Test pool using the Test app, and in the Dev pool using the Dev app. |
| D7 | Keep the existing username-based reviewer route only for the Production app; it routes to the **Test** backend. The `development` and `preview` EAS environments leave every `EXPO_PUBLIC_REVIEW_*` variable unset. |
| D8 | Store records: keep the existing `com.tourmgmt.app.dev` records (ASC `6822635381`, Play listing) for the Dev app; create new records for `com.tourmgmt.app.test`; Production records are pending. |
| D9 | Use TestFlight external testing and Google Play testing tracks for Test distribution. iOS ad hoc distribution is an emergency-only fallback. |
| D10 | Store builds only; defer OTA updates. Do not configure an EAS Update release workflow for these variants. |
| D11 | The development client, `localpreview` and the new `development-store` profile build the Dev identity with an explicit EAS environment `development`. Without it, EAS would pick `preview` for internal builds, which holds the test values. Local mock data remains available for development only. |
| D12 | Do not commit populated `.env` files or backend values. Build-time values live in the EAS `development` (Dev), `preview` (Test) and `production` environments, synced from the tour-data-api SSM handover: `development` by hand (`make eas-sync-dev`), the others by the [deployment workflow](../guides/deployment.md). Local Expo reads them from `.env.local`, written by `make env-local`. |
| D13 | Register a separate Firebase Android app and FCM configuration for each package. A compatible APNs authentication key may be shared between the iOS apps. |
| D14 | The existing rider “Delete my account” behavior deletes the Cognito account only; it does not imply deletion of API-owned records. |

Google Play accounts subject to the personal-account policy must complete a closed test with at least 12 testers opted in continuously for 14 days against the Production app before applying for production access. Clean up test records from Production before go-live.

The existing OrgConfig/setup-link and QR behavior is dormant and out of scope. The variant only selects the custom URL scheme; it does not alter setup parsing, signing, validation or routing.

## Store compliance and review

| Store requirement | Release consideration |
| --- | --- |
| Apple App Review Guideline 2.1 | Supply a working demo account and complete review instructions. Production review credentials use the reviewer routing to a Test account. |
| Apple Guideline 5.1.1(v) | Keep the in-app account deletion path available. Explain accurately that current deletion is Cognito-only; backend-owned data deletion is a separate backend responsibility. |
| TestFlight expiry | TestFlight builds expire after 90 days. Publish a replacement build before testers' access expires. |
| TestFlight external testing | Complete Beta App Review when Apple requires it, and provide beta test information plus a usable demo login for that app's backend. |
| Google Play internal testing | Internal testing supports up to 100 testers; use it for small, rapid distribution. |
| Google Play Data safety | Provide an account/data deletion URL and accurate disclosure of data collected and shared. |
| Google Play personal accounts | If applicable, complete the closed-test requirement (12 testers for 14 days) and request production access. |

## Build configuration

### `app.config.ts`

`APP_VARIANT` accepts `dev`, `test` or `production`. Unset or empty resolves to `dev`; Production must be set explicitly; any other value (for example `prod`) throws "Unknown APP_VARIANT", so a typo cannot silently produce the wrong identity. The Expo config selects the app name, scheme, icons and platform identifiers from one table, and exports `extra.appVariant` for runtime UI. `GOOGLE_SERVICES_JSON` is optional and is applied only when EAS supplies it. Do not reintroduce static bundle identifiers, Android packages, store build numbers or universal-link filters in `app.json`.

Plain `npx expo start`, `npm run android` and `npm run ios` therefore build the Dev identity. Inspect Production with `APP_VARIANT=production npx expo config --type public`.

### `eas.json`

| Profile | EAS environment | `APP_VARIANT` | Purpose |
| --- | --- | --- | --- |
| `development` | `development` | `dev` | Development client, mock data |
| `development-store` | `development` | `dev` | Store-distributed Dev app on the existing `.dev` records, dev backend, manual only |
| `localpreview` | `development` | `dev` | Internal APK against the dev backend |
| `test` | `preview` | `test` | Store-distributed Test app, Test channel, auto-increment |
| `adhoc` | Inherits `test` | `test` | Emergency internal iOS ad hoc build only |
| `production` | `production` | `production` | Store-distributed Production app, Production channel, auto-increment |

Submit configuration: `development-store` targets ASC `6822635381` and Play `internal` (`completed`); `test` targets the placeholder `<ASC_APP_ID_TEST>` until the `.test` record exists, and Play `internal` (`completed`); `production` targets the placeholder `<ASC_APP_ID_PROD>` and Play `alpha` (`draft`). Review and release timing remain controlled by the release owner.

### EAS environment variables

Configure app-specific values in the EAS environment; public `EXPO_PUBLIC_*` values are embedded in the app and are not secrets.

| Variable | `development` (Dev) | `preview` (Test) | `production` |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_AWS_REGION` | Dev | Test | Prod |
| `EXPO_PUBLIC_AWS_USER_POOL_ID` | Dev | Test | Prod |
| `EXPO_PUBLIC_AWS_USER_POOL_WEB_CLIENT_ID` | Dev | Test | Prod |
| `EXPO_PUBLIC_AWS_IDENTITY_POOL_ID` | Dev, if used | Test, if used | Prod, if used |
| `EXPO_PUBLIC_TOUR_DATA_API_BASE_URL` | Dev | Test | Prod |
| `EXPO_PUBLIC_PAYMENTS_API_BASE_URL` | Dev, if published | Test, if published | Prod, if published |
| `EXPO_PUBLIC_REVIEW_USERNAME` | Not set | Not set | Reviewer email |
| `EXPO_PUBLIC_REVIEW_AWS_REGION`, `EXPO_PUBLIC_REVIEW_AWS_USER_POOL_ID`, `EXPO_PUBLIC_REVIEW_AWS_USER_POOL_WEB_CLIENT_ID`, `EXPO_PUBLIC_REVIEW_AWS_IDENTITY_POOL_ID`, `EXPO_PUBLIC_REVIEW_TOUR_DATA_API_BASE_URL`, `EXPO_PUBLIC_REVIEW_PAYMENTS_API_BASE_URL` | Not set | Not set | Test |
| `GOOGLE_SERVICES_JSON` (file, sensitive) | Dev Firebase file | Test Firebase file | Production Firebase file |



Never define reviewer routing in `development` or `preview`: the Dev and Test apps have no other backend path. Keep service-account keys and Firebase files out of source control.

## Runtime reviewer routing

The Production build starts on its primary profile. Before authenticating, `routeBackendForLogin()` sends only the configured reviewer username to the Test Cognito pool and API. After that sign-in succeeds, the app writes `review.active` to SecureStore.

On restart, `App.tsx` loads the current primary OrgConfig/environment and initializes the backend router first. It then checks `review.active`; when set, it configures Amplify and the API client for the Test reviewer profile **before** mounting `AuthProvider`. `AuthContext` therefore calls `getCurrentUser()` and `fetchAuthSession()` against the same pool that owns the persisted session. Successful reviewer authentication refreshes the flag; sign-out clears it. Ordinary Production users, and all users of the Dev and Test apps, do not activate this routing. Server-side authorization remains authoritative.

## Environment strip and diagnostics

`EnvBanner` is mounted at the app root and reads the variant through `src/config/appVariant.ts` (`getAppVariant()`, `getEnvBannerLabel()`). It shows an accessible, persistent strip on every screen, including setup, loading and login: an orange **DEV** strip in the Dev app and a red **TEST** strip in the Test app. Production has no strip, including during a reviewer session. For clean screenshots, `EXPO_PUBLIC_ENV_BANNER=off` hides the strip in a local Dev or Test run and gives the same layout as Production; it is on by default and any other value keeps it on. Expo inlines the value when it bundles, so restart with a clean cache: `make start BANNER=off`. No `eas.json` profile sets it, it must not be added to an EAS environment, and `tools/web.sh` builds with a clean environment, so distributed Dev and Test builds and the published web sites always show the strip. On web, the `extra.appVariant` of the export decides the strip, so the dev and test sites show it and prod does not. Page headers (`headerMetrics.ts`) skip the status-bar inset when the strip is shown, because the strip already clears it. Startup logging reports only the app variant and API host; do not log credentials, tokens or full configuration.

## Release process

1. Configure and verify the EAS `development`, `preview` and `production` values independently, including each Android Firebase file.
2. Build and distribute the Test variant. Exercise Test signup, login, push, offline behavior and key organizer/rider workflows, using the TEST strip to confirm the backend.
3. Complete required store-track testing. Where Google's personal-account requirement applies, run the 12-tester / 14-day Production-app test and remove test data from Production before go-live.
4. Build the Production variant and smoke-test the actual Production build on iOS and Android before submission. Verify its name, IDs, scheme, absence of any strip, API host, reviewer login and account deletion flow.
5. Submit to App Review / Play review with working reviewer credentials and release notes. Hold or manually release store submissions after approval; do not promote a Dev or Test binary to the Production app because they have different identifiers.
6. Keep the Dev and Test listings on their own backends after the Production app is live. Never use Production credentials or personal data in the Dev or Test pools.

See the step-by-step [EAS build and release guide](../guides/eas-build-and-release.md).

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Testers mistake the Dev or Test app for Production, or each other | Distinct app names, bundle/package IDs, URL schemes, store listings and coloured strips (orange DEV, red TEST). Replace placeholder icons with DEV and TEST artwork. |
| A Production reviewer session restores against the wrong Cognito pool | Persist `review.active` only after successful reviewer authentication and apply the review profile before the Auth provider's first session lookup. |
| A dev build picks up test values | Dev profiles set `environment: development` explicitly; `development` is synced only by hand. |
| Identifiers or service files reach the wrong EAS environment | Maintain separate EAS values and file variables per environment; verify the build's environment and app identity before submission. |
| Test data enters Production | Dev and Test apps never reach the prod backend; smoke-test Production intentionally and follow the Google test-data cleanup step. Backend access control remains required. |
| A mistyped `APP_VARIANT` builds the wrong identity | Unknown values fail the app config. |
| Placeholder branding creates store/review confusion | Replace the copied icons with final artwork containing a prominent DEV or TEST ribbon before wider distribution. |

## Implementation plan

- [x] Add variant-specific Expo identifiers, names, schemes and icons for Dev, Test and Production.
- [x] Configure EAS Dev (`development`, `development-store`, `localpreview`), Test, emergency ad hoc and Production profiles and submission tracks.
- [x] Restore reviewer sessions before Amplify session lookup and show the DEV/TEST root strip.
- [x] Document environment isolation, compliance and the EAS build/release procedure.
- [ ] Create the `com.tourmgmt.app.test` store records and set `submit.test.ios.ascAppId`.
- [ ] Replace placeholder Dev and Test icons with final DEV and TEST artwork.
