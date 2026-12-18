# Firebase and push setup

_Last updated: 2026-12-17_

Use this guide to set up Firebase for one app variant. Repeat it for each of the three Android packages (Dev, Test, Production). The [deployment guide](deployment.md#7-store-records-and-credentials) and the [EAS build and release guide](eas-build-and-release.md#4-credentials-and-push-setup) point here.

**Who:** release owner, with Owner or Editor access to the Firebase project and access to the Expo project.

## How push works in this app

The app asks for notification permission and gets an **Expo push token** (`getExpoPushTokenAsync` in [`pushService.ts`](../../src/services/push/pushService.ts)). It registers that token with tour-data-api. The backend sends notifications through the Expo Push Service, which delivers them through:

- **Android:** Firebase Cloud Messaging (FCM) HTTP v1. The app needs the Firebase config file `google-services.json` at build time, and Expo needs an FCM V1 service-account key to send.
- **iOS:** APNs, using the push key stored in EAS credentials. iOS does not use Firebase; there is no `GoogleService-Info.plist`.

So each Android package needs two things from Firebase:

| Item | Where it goes | Used by |
| --- | --- | --- |
| `google-services.json` | EAS file variable `GOOGLE_SERVICES_JSON` in the variant's EAS environment | The build: [`app.config.ts`](../../app.config.ts) sets `android.googleServicesFile` only when the variable exists |
| FCM V1 service-account key (JSON) | EAS credentials for the Android package (`eas credentials`) | Expo Push Service, to send to FCM |

Web never registers a push device.

## Variants

| Variant | Android package | EAS environment | Build profiles |
| --- | --- | --- | --- |
| Dev | `com.tourmgmt.app.dev` | `development` | `development`, `development-store`, `localpreview` |
| Test | `com.tourmgmt.app.test` | `preview` | `test`, `adhoc` |
| Production | `com.tourmgmt.app` | `production` | `production` |

Each package has its own Firebase Android app, its own `google-services.json` and its own FCM V1 key (design decision D13 in [app variants](../design/app-variants-and-environments.md)). Never put one variant's file or key in another variant's environment or credentials.

Use **one Firebase project per variant**, for example `tour-mgmt-dev`, `tour-mgmt-test` and `tour-mgmt-prod`. Each project then has its own FCM key, and a key leaked from Dev or Test cannot send to Production users. If the Dev Android app already exists in a Firebase project, keep it there and create the Test and Production apps in new projects.

## 1. Create the Firebase project

1. Open the [Firebase console](https://console.firebase.google.com/) and select **Create a project**.
2. Name it after the variant, for example `tour-mgmt-test`.
3. Google Analytics is not needed for push; you can turn it off.

**Done when** the project's overview page opens.

## 2. Add the Android app and download `google-services.json`

1. In the project overview, select **Add app** > **Android**.
2. **Android package name:** the variant's package from the [table](#variants), exactly. It cannot be changed later.
3. **App nickname:** the store name, for example `Tour Mgmt (Test)`.
4. **Debug signing certificate SHA-1:** leave empty. FCM does not need it; the SHA-1 values are added to the API key in [step 5](#5-restrict-the-firebase-api-key).
5. Select **Register app**, then **Download google-services.json**. Skip the remaining SDK steps: the Expo build does them.

Check that the file belongs to the right package:

```sh
grep '"package_name"' google-services.json
# "package_name": "com.tourmgmt.app.test"
```

The file can be downloaded again any time from **Project settings** > **General** > **Your apps**.

The file is not a secret: its API key and IDs can be read from any built APK. Do not commit it anyway: the repository ignores `google-services*.json` (`.gitignore`), and `.easignore` keeps local copies out of EAS uploads, so a build cannot silently use a stray local file.

**Done when** the file's `package_name` matches the variant.

## 3. Upload `google-services.json` to EAS

Upload the file as a **file** variable into the variant's EAS environment only. Run the command from the folder that holds the file:

```sh
# Test
npx eas-cli@latest env:set --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
  --environment preview --visibility sensitive --scope project
```

Use `--environment development` for Dev and `--environment production` for Production.

Or let the script do it. It applies the same branch rules as the EAS sync (`preview` only from `develop`, `production` only from `main`), checks the JSON and the package name for the environment, then sets a sensitive file variable for that environment only (it unlinks a shared variable first). `--file` takes any file name, with or without a path, and defaults to `./google-services.json`:

```sh
node tools/backend-config.mjs google-services --environment preview --file ~/keys/test-google-services.json --dry-run
node tools/backend-config.mjs google-services --environment preview --file ~/keys/test-google-services.json
# or: make eas-google-services EAS_ENV=preview FILE=~/keys/test-google-services.json
```

- `--type file` is required. Without it, EAS stores the path text instead of the file, and the build fails in Prebuild with `"google-services.json" is missing`.
- `--visibility sensitive`, not `secret`: the contents are compiled into the app, so `secret` protects nothing and makes EAS warn about hidden values in the app config.
- Give exactly one `--environment`. A variable linked to several environments has the same value in all of them.

**Moving the Dev file out of `preview`.** Before 2026-12, `preview` held the Dev app's file. When you set up Test, put the Dev file in `development` first, then replace the `preview` file:

```sh
npx eas-cli@latest env:list preview --format long         # check which package the current file is for
npx eas-cli@latest env:set --name GOOGLE_SERVICES_JSON --type file --value ./dev/google-services.json \
  --environment development --visibility sensitive --scope project
npx eas-cli@latest env:delete preview --variable-name GOOGLE_SERVICES_JSON --variable-environment preview
npx eas-cli@latest env:set --name GOOGLE_SERVICES_JSON --type file --value ./test/google-services.json \
  --environment preview --visibility sensitive --scope project
```

The deployment workflow never writes `GOOGLE_SERVICES_JSON`; it is managed only by hand.

**Done when** `npx eas-cli@latest env:list <environment> --format long` shows `GOOGLE_SERVICES_JSON` with type `file`, in that environment only.

## 4. Create the FCM V1 key and add it to EAS

FCM HTTP v1 is enabled by default on new Firebase projects. Check it under **Project settings** > **Cloud Messaging**: **Firebase Cloud Messaging API (V1)** must show *Enabled*. If it does not, open the menu next to it and enable the API in Google Cloud Console.

Create the key:

1. **Project settings** > **Service accounts** > **Firebase Admin SDK**.
2. Select **Generate new private key** and confirm. A JSON file downloads.
3. Store it in the team's password manager or secret store. Never commit it, put it in an EAS environment variable, or send it over chat. Anyone holding it can send notifications to every user of that app.

Upload it to EAS:

```sh
npx eas-cli@latest credentials -p android
```

1. Select a build profile for the variant: `development-store` for Dev, `test` for Test, `production` for Production. Credentials are stored per package, so one upload covers every profile of that variant.
2. Select **Google Service Account** > **Manage your Google Service Account Key for Push Notifications (FCM V1)** > **Set up a Google Service Account Key for Push Notifications (FCM V1)**, and give the path to the JSON file.

This key is different from the Google Play service-account key that EAS Submit uses ([EAS guide §4](eas-build-and-release.md#android)). Do not swap them: one is for Firebase, the other for Play Console.

Delete the downloaded JSON file from your machine once it is stored and uploaded.

**Done when** `npx eas-cli@latest credentials -p android` shows an FCM V1 service-account key for the package.

## 5. Restrict the Firebase API key

Firebase creates an API key named *Android key (auto created by Firebase)*; it is the `current_key` in `google-services.json`. Restrict it to the app so that a copy of the key cannot be used elsewhere.

1. In [Google Cloud Console](https://console.cloud.google.com/), select the Firebase project, then **APIs & Services** > **Credentials**, and open the Android key.
2. **Application restrictions:** **Android apps**. Add the package name with each SHA-1 the app can be signed with:
   - **App signing key** (Play installs): Play Console > the app > **App integrity** > **App signing**, *App signing key certificate*. It exists only after the first upload to Play.
   - **Upload key** (EAS builds installed outside Play, such as `localpreview` APKs and internal builds): shown by `npx eas-cli@latest credentials -p android` for the keystore.
3. **API restrictions:** leave as created by Firebase, or restrict to the APIs Firebase lists for the key (they include Firebase Installations API and FCM Registration API). Restricting it to too few APIs stops token registration.
4. Save. Changes can take a few minutes to apply.

A wrong or missing SHA-1 blocks token registration on devices signed with that key. Test push on a Play-installed build and on an EAS-installed build after changing the restriction.

**Done when** the key lists the package with both SHA-1 values.

## 6. iOS push (APNs)

iOS needs no Firebase setup. Make sure the iOS app ID has the Push Notifications capability and EAS has an APNs key:

```sh
npx eas-cli@latest credentials -p ios
```

Select the variant's profile, then **Push Notifications: Manage your Apple Push Notifications Key** and set up or reuse a key. One APNs key can serve all three bundle IDs in the same Apple team. See [EAS guide §4](eas-build-and-release.md#ios).

## 7. Verify

Build the variant (deployment workflow, or the manual commands in [Dev (manual)](deployment.md#dev-manual)), install it on a real device, then:

1. In the EAS build page, the **Environment variables** tab lists `GOOGLE_SERVICES_JSON`.
2. Sign in and allow notifications. The app registers its token with the backend; on Android, a missing or wrong Firebase setup shows as a token error in the device log (`adb logcat | grep -i -E "PushService|firebase"`).
3. As an administrator, send an announcement with push turned on to an audience that includes your user. The notification arrives on the device with the app in the background.
4. Tap it. The app opens on the notification's destination or the inbox.
5. Repeat on iOS.

**Done when** both platforms receive and open the notification.

## Checklist per variant

| Step | Dev | Test | Production |
| --- | --- | --- | --- |
| Firebase project | existing | `tour-mgmt-test` | `tour-mgmt-prod` |
| Android app for the package | `com.tourmgmt.app.dev` | `com.tourmgmt.app.test` | `com.tourmgmt.app` |
| `GOOGLE_SERVICES_JSON` (file, sensitive) | `development` | `preview` | `production` |
| FCM V1 key in EAS credentials | via `development-store` | via `test` | via `production` |
| API key restricted (package + SHA-1s) | yes | yes, after first Play upload | yes, after first Play upload |
| APNs key in EAS credentials | yes | yes | yes |
| Push verified on Android and iOS | yes | yes | yes |

Replace the project names with the ones you chose.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Build fails in Prebuild with `"google-services.json" is missing` | `GOOGLE_SERVICES_JSON` is a `string` variable holding a path. Delete it and recreate it with `--type file` ([step 3](#3-upload-google-servicesjson-to-eas)). |
| Android: no token, log shows `Default FirebaseApp is not initialized` | The build had no `GOOGLE_SERVICES_JSON`, so `googleServicesFile` was left out. Add the variable to the profile's EAS environment and rebuild. A Dev build missing it may have used `preview`; check `environment` in `eas.json`. |
| Android: token registers but nothing arrives; Expo receipt says `InvalidCredentials` | No FCM V1 key in EAS credentials for this package, or a key from another project ([step 4](#4-create-the-fcm-v1-key-and-add-it-to-eas)). |
| Expo receipt says `MismatchSenderId` | The app's `google-services.json` and the FCM V1 key come from different Firebase projects. Use the same project for both. |
| Token registration fails with `PERMISSION_DENIED` or "Requests from this Android client application are blocked" | The API key restriction lacks this package or the SHA-1 the build is signed with ([step 5](#5-restrict-the-firebase-api-key)). |
| iOS: no notification | The app ID lacks the Push Notifications capability, or EAS has no APNs key for the bundle ID ([step 6](#6-ios-push-apns)). |
| The user sees no prompt and gets nothing | Permission was denied earlier. Enable notifications for the app in the device settings; the inbox still works without push. |
