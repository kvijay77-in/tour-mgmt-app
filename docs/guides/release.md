# App release and distribution

_Last updated: 2026-12-17_

This guide is a short overview of **EAS client builds**, not backend infrastructure deployment. The authoritative step-by-step instructions for the separate Dev, Test and Production apps are in the [EAS build and release guide](eas-build-and-release.md) and [app-variants design](../design/app-variants-and-environments.md). The backend's [deployment guide](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/guides/deployment.md) owns all AWS resources and service setup.

1. Complete `npm run lint`, `npm run typecheck` and `npm test` as described in the [development guide](development.md).
2. Sign in with `npx eas-cli@latest login` and verify the linked Expo project.
3. Backend values in the EAS `preview` (Test) and `production` environments are synced by the [deployment workflow](deployment.md); `development` (Dev) is synced by hand with `make eas-sync-dev`. `APP_VARIANT` is `dev`, `test` or `production` and defaults to `dev`; inspect the resolved variant with `APP_VARIANT=test npx expo config --type public` or the Production equivalent.
4. Run the [deployment workflow](deployment.md) on `develop` for the Test app (`test` profile, test backend) and on `main` for the Production app (`production` profile). Dev builds are manual ([Dev (manual)](deployment.md#dev-manual)): `development` (dev client), `localpreview` (internal APK) and `development-store` (the Dev app on its store records). `adhoc` is emergency-only.
5. Verify the EAS environment-variable summary, app identity, DEV/TEST strip and backend before distributing or submitting.

See the full [build, credential, store setup, tester and troubleshooting steps](eas-build-and-release.md).

Never publish tester passwords, signing keys or real setup links in release notes.
