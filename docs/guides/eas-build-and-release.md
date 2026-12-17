# EAS build and release guide

_Last updated: 2026-12-17_

Use this guide to configure, build, submit and verify the Dev, Test and Production versions of tour-mgmt-app. The three apps have separate store records and identifiers, and each uses its own backend: Dev the dev backend, Test the test backend, Production the prod backend. See the [app variants design](../design/app-variants-and-environments.md) for rationale and compliance decisions. Store builds normally run from the deployment workflow; its prerequisites, settings and steps are in the [deployment guide](deployment.md). `develop` builds Test (profile `test`, EAS environment `preview`) and `main` builds Production (profile `production`, EAS environment `production`). Dev builds (profiles `development`, `development-store`, `localpreview`, EAS environment `development`) are manual only; see [Dev (manual)](deployment.md#dev-manual).

## 1. Prerequisites

1. Have an Expo account with access to the project and the App Store Connect / Play Console accounts.
2. Install Node.js and npm, then install this repository's dependencies with `npm ci`.
3. Sign in to EAS:

   ```sh
   npx eas-cli@latest login
   ```

4. Confirm the EAS project is linked to the project ID in `app.json`. Do not run `eas init` against an established project without release-owner approval.
5. Ensure each new store record exists before its first build or submit. Configure credentials and EAS environment variables before starting EAS Build.

## 2. Variant and version checks

`APP_VARIANT` is a build-time input with the values `dev`, `test` and `production`. Every profile sets it explicitly. Unset or empty means `dev`; Production must be asked for explicitly; any other value (for example `prod`) makes the app config fail with "Unknown APP_VARIANT". Verify the public Expo config without starting a build:

```sh
npx expo config --type public                          # dev
APP_VARIANT=test npx expo config --type public
APP_VARIANT=production npx expo config --type public
```

Check the name, scheme, iOS bundle ID, Android package, `extra.appVariant`, icon paths and Firebase file path:

| Variant | Name | Scheme | Bundle ID / package |
| --- | --- | --- | --- |
| `dev` | Tour Mgmt (Dev) | `tour-mgmt-app-dev` | `com.tourmgmt.app.dev` |
| `test` | Tour Mgmt (Test) | `tour-mgmt-app-test` | `com.tourmgmt.app.test` |
| `production` | Tour Mgmt | `tour-mgmt-app` | `com.tourmgmt.app` |

 With `GOOGLE_SERVICES_JSON` unset, `googleServicesFile` must be absent.

Build numbers are managed remotely by EAS (`cli.appVersionSource: remote`). Initialize or inspect them per platform/app as needed:

```sh
npx eas-cli@latest build:version:set
```

Follow the prompts for the applicable EAS project and platform. Do not restore local `ios.buildNumber` or `android.versionCode` values in `app.json`.

## 3. Create the store records

### App Store Connect

Create a separate iOS app record for each bundle identifier:

- Production: `com.tourmgmt.app` (pending)
- Test: `com.tourmgmt.app.test` (new)
- Dev: `com.tourmgmt.app.dev` (existing record `6822635381`, kept for `development-store` builds)

Set the names to match the variant table. Enable the Push Notifications capability for each app ID. Record the numeric App Store Connect app ID of each record in `eas.json`: `submit.development-store.ios.ascAppId` is `6822635381`; `submit.test.ios.ascAppId` keeps the placeholder `<ASC_APP_ID_TEST>` and `submit.production.ios.ascAppId` the placeholder `<ASC_APP_ID_PROD>` until those records exist. Configure manual release / developer-controlled release timing rather than automatically releasing on approval.

### Google Play Console

Create one Play app record per Android package (`com.tourmgmt.app`, `com.tourmgmt.app.test`, and the existing `com.tourmgmt.app.dev`). Complete App content, privacy policy, Data safety, content rating, target audience and the required account/data deletion link for each listing. Enable managed publishing if release approval must be separated from review approval.

The first Android upload for a new Play app must be uploaded manually in Play Console. After Play App Signing is enabled and the first artifact is accepted, subsequent submissions can use EAS Submit. Follow Play's current account-specific closed-testing rules; for affected personal developer accounts, maintain at least 12 opted-in testers for 14 continuous days against the Production app, then request production access and clean up the test records from Production.

## 4. Credentials and push setup

Run `npx eas-cli@latest credentials` and select each platform/profile/app as prompted. Credentials are keyed by bundle ID: the existing `com.tourmgmt.app.dev` credentials (created for the old `test` profile) carry over to `development-store`; `com.tourmgmt.app.test` needs new ones, created once interactively with the `test` profile.

### iOS

- Create/select an iOS distribution certificate and provisioning profile for each bundle ID.
- Enable Push Notifications on both App IDs.
- Configure an App Store Connect API key (`.p8`) with App Manager access for EAS Submit. Keep the key out of the repository and back it up securely.
- Configure an APNs authentication key for push; the same APNs key can be used for both apps when the Apple account permits it.

### Android

- Configure an Android upload keystore and enable Play App Signing. Back up the upload keystore and recovery information securely outside the repository.
- Invite a Google service account in Play Console with the release permissions needed by EAS Submit.
- Create a separate Firebase Android app for each package and enable FCM. Download a matching `google-services.json` for each app.
- Upload each Firebase file as an EAS **file** environment variable named `GOOGLE_SERVICES_JSON`: Dev file (`com.tourmgmt.app.dev`) in `development`, Test file (`com.tourmgmt.app.test`) in `preview`, Production file in `production`. The file that was in `preview` before 2026-12 is the Dev app's file; move it to `development`. Set the variable visibility to sensitive: the file's contents are compiled into the app binary, so `secret` adds no protection and makes EAS warn about hidden values in the app config. The app config uses the supplied file only when the variable exists. The repository ignores `google-services*.json`.
- Configure Firebase Cloud Messaging v1 credentials for Expo Push Service using the matching project. Do not mix the Firebase apps of different variants.

`google-services.json` files must be uploaded as EAS **file** environment variables (`--type file`). Without `--type file`, EAS stores the path text instead of the file, and the build fails in Prebuild with `"google-services.json" is missing`. Run the command from the folder that holds the matching Firebase file.

The file is not a secret: its API key and IDs are readable in any built APK. Protect the project by restricting the API key to the Android package and signing SHA-1 in Google Cloud Console, and keep the FCM service-account key out of the app.

```sh
npx eas-cli@latest env:set --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --visibility sensitive --scope project
```

## 5. Configure EAS environments

The Dev app uses the EAS environment `development`, Test uses `preview` and Production uses `production`. The EAS free plan has no custom environment names, so the Test environment cannot be renamed to `test`. `EXPO_PUBLIC_*` variables are bundled into the app; treat them as public configuration, never as secrets.

The workflow syncs the backend `EXPO_PUBLIC_*` values of `preview` (from the test backend) and `production` (from the prod backend, plus the reviewer variables from the test backend) before every build. `development` is synced by hand from the dev backend with `make eas-sync-dev`. See [EAS environment sync](deployment.md#eas-environment-sync) for the full variable table. Set only these by hand:

| Variable | `development` (Dev) | `preview` (Test) | `production` |
| --- | --- | --- | --- |
| `GOOGLE_SERVICES_JSON` (file, sensitive) | Dev Firebase file | Test Firebase file | Production Firebase file (section 4) |
| `EXPO_PUBLIC_SETUP_HMAC_KEY` | As needed | As needed | As needed |

Each variable must belong to one environment only. A variable linked to several environments takes the same value in all of them, and writing it changes all of them. The workflow splits such variables automatically; when you add a variable by hand, select a single environment.

Inspect the environments with:

```sh
npx eas-cli@latest env:list development --format long
npx eas-cli@latest env:list preview --format long
npx eas-cli@latest env:list production --format long
```

`env:pull` writes local environment files; keep those files private and untracked. The build profiles own `APP_VARIANT`, mock-data mode, log level, API debug logging and QR dev-format flags.

## 6. `eas.json` profile reference

| Profile | Distribution | Environment / channel | Notes |
| --- | --- | --- | --- |
| `development` | Internal | `development` | Development client, Dev app identity, mock data on |
| `development-store` | Store | `development` / `development` | Dev app on the existing `.dev` store records, dev backend, manual only; EAS Submit targets TestFlight `6822635381` and Play internal (`completed`) |
| `localpreview` | Internal APK | `development` / `localpreview` | Android local-preview workflow, Dev app identity and dev backend |
| `test` | Store | `preview` / `test` | Test app, auto-increment, EAS Submit targets internal testing (`completed`) |
| `adhoc` | Internal | Inherits `test` | Emergency iOS ad hoc only |
| `production` | Store | `production` / `production` | Production app, auto-increment, EAS Submit targets alpha (`draft`) |

The dev profiles set `environment: development` explicitly: without it EAS picks `preview` for internal builds, which holds the test values. Confirm the EAS environment's variables are populated before starting any store profile. Never override `APP_VARIANT` when invoking a store build.

## 7. Build and submit

Run the deployment workflow on `develop` for the Test app or on `main` for Production. Dev store builds are manual: `npx eas-cli@latest build -p <platform> --profile development-store [--auto-submit]`, or `eas submit -p <platform> --profile development-store` for an existing build. The [deployment guide](deployment.md) covers the prerequisites, [first run](deployment.md#first-test-run) (including the manual first Android upload), [inputs](deployment.md#running-a-deployment), [store tracks](deployment.md#store-submission) and [terminal builds for emergencies](deployment.md#local-and-emergency-publishing). Review build logs and generated metadata before each release; EAS Submit does not replace human review of the target app and release track.

### Emergency iOS ad hoc

This is for urgent direct distribution only, not the normal TestFlight workflow. Register tester devices, then build:

```sh
npx eas-cli@latest device:create
npx eas-cli@latest build -p ios --profile adhoc
```

The ad hoc build inherits the Test variant and its Test backend. Recreate the provisioning profile after adding devices if EAS requests it.

## 8. Verify builds and tester distribution

For each build, verify in the EAS build details' **Environment variables** tab which environment and variables were used. Also inspect the binary and test it on a real device:

- Confirm app name, store record, iOS bundle ID / Android package and URL scheme match the intended variant.
- Confirm the Dev app shows the orange DEV strip and the Test app the red TEST strip on login and every subsequent screen, and the Production app shows neither, even for the reviewer account.
- Confirm Dev and Test signup, authentication, API calls and push notifications use their own backend (dev and test). Confirm Production uses Prod for normal accounts and Test only for the reviewer username.
- Smoke-test the actual Production build on iOS and Android before each release. Verify sign-in, account deletion, key organizer operations, offline behavior and the reviewer's demo path.

### Testers

- **TestFlight:** add testers to an external group, provide test information and a Test demo login, and complete Beta App Review if requested. Remind testers that TestFlight builds expire after 90 days.
- **Google Play internal testing:** add up to 100 testers and share the opt-in link. Use the Test app for user testing before a Production release, and the Dev app (`development-store`) for ad hoc trials against the dev backend.
- **Google Play closed testing:** where personal-account policy applies, keep at least 12 testers opted in for 14 continuous days against the Production app before applying for production access. Check that test records are removed from Production before launch.

### Store review

Supply working reviewer credentials and clear sign-in instructions in App Review / Play review notes. The configured reviewer username in the Production app routes to the Test Cognito pool/API; the review account must be pre-created in that Test pool with the required role. In the Dev and Test apps the reviewer signs in as a normal user against that app's own backend; leave all reviewer routing variables unset in EAS `development` and `preview`. Keep a manual release hold until the authorized release owner approves publication.

## 9. Release checklist

- [ ] Confirm correct app record, profile, EAS environment and identifiers for the platform.
- [ ] Confirm environment values and matching Firebase file are set; verify no unintended reviewer variables are in `development` or `preview`.
- [ ] Run lint, typecheck and tests; review the actual EAS build's environment-variable summary.
- [ ] Verify DEV/TEST strip behavior, API destination, sign-up, authentication, push, offline and account deletion.
- [ ] Smoke-test the Production app build on both iOS and Android before release.
- [ ] Complete TestFlight / Play testing requirements and clean Production test records where required.
- [ ] Provide working reviewer credentials, app review notes, privacy disclosures and deletion URL.
- [ ] Submit with managed/manual release controls, inspect review feedback, then release only with approval.

## 10. Troubleshooting

| Symptom | Check |
| --- | --- |
| Build has the wrong name or IDs | Verify the profile's `APP_VARIANT` (`dev`, `test` or `production`) and the resolved public Expo config. A build with no `APP_VARIANT` is Dev. Check the EAS environment summary. |
| Test login/API uses the wrong backend | Ensure the EAS `preview` AWS/API variables contain the test values and `EXPO_PUBLIC_REVIEW_*` is unset. Verify Test has `extra.appVariant=test`. |
| Dev build uses test values | The profile lacks `environment: development`, so EAS used `preview`. Check `eas.json` and run `make eas-sync-dev`. |
| DEV/TEST strip missing or wrong | Check `Constants.expoConfig?.extra?.appVariant`, app config output, and the profile: dev profiles show DEV (orange), `test`/`adhoc` show TEST (red), `production` shows none. |
| Reviewer restart cannot restore the persisted session | Confirm the Production build includes all reviewer variables and SecureStore contains the reviewer flag. The app must restore the review profile before `AuthProvider` mounts. |
| Android Firebase/FCM setup fails | Ensure `GOOGLE_SERVICES_JSON` is an EAS file variable from the Firebase app matching the exact Android package. Do not commit it or reuse the other variant's file. |
| iOS push notifications fail | Check the App ID Push capability, provisioning profile and APNs key; verify credentials for the right Apple team. |
| EAS Submit targets the wrong listing/track | Verify `ascAppId` or Android `track` under the chosen submit profile and the build's bundle ID/package before submitting. |
| First Android auto-submit fails | Upload the first AAB manually in Play Console and enable Play App Signing before using EAS Submit for later releases. |
| Store build number conflict | Run `npx eas-cli@latest build:version:set` and confirm the remote version for the correct app/platform. |
| `googleServicesFile` points to a missing local path (`"google-services.json" is missing` in Prebuild) | Run `npx eas-cli@latest env:list --environment <env> --format long` and check that `GOOGLE_SERVICES_JSON` has `type file`. A `string` variable holds only the path text; delete it and recreate it with `--type file`. The property is intentionally omitted if the variable is absent. |
| TestFlight build expires | TestFlight builds expire after 90 days; build and distribute a replacement. |
