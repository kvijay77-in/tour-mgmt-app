# App variants, distribution and organization setup

_Last updated: 2026-12-17_

The stores offer three separately installed variants from the same codebase. Production uses bundle/package ID `com.tourmgmt.app` and scheme `tour-mgmt-app`; Test uses `com.tourmgmt.app.test` and `tour-mgmt-app-test`; Dev uses `com.tourmgmt.app.dev` and `tour-mgmt-app-dev`. EAS selects the variant at build time. Dev builds use the dev backend only and Test builds the test backend only; Production defaults to Prod and routes the configured store reviewer to Test. See [app variants and environments](app-variants-and-environments.md) and the [EAS build and release guide](../guides/eas-build-and-release.md).

The existing OrgConfig flow accepts organizer setup links or QR codes: `OrgSetupScreen.tsx` processes setup payloads and `AppConfigContext.tsx` stores the configuration used by authentication. This flow is dormant and out of scope for the app-variant change; its parsing, signing and runtime behavior are unchanged. Only its custom URL scheme is renamed.

```mermaid
flowchart TD
  Start[Open app] --> Saved{Organizer configured?}
  Saved -->|Yes| Login[Sign in]
  Saved -->|No| Setup[Open setup link or scan setup QR]
  Setup --> Validate[Validate and save organizer setup]
  Validate --> Login
  Login --> First{First sign-in?}
  First -->|Yes| Change[Set new password]
  First -->|No| Home[Open available modules]
  Change --> Home
```

`tools/setup-link-generator.html` is a publisher-side setup tool; `tools/backend-config.mjs` syncs the backend values into the EAS build environments from the [deployment workflow](../guides/deployment.md). Keep signing material and organizer-specific settings out of public documentation. Consult [configuration](../guides/configuration.md), [release](../guides/release.md) and the detailed [EAS build guide](../guides/eas-build-and-release.md). The backend [deployment guide](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/guides/deployment.md) owns infrastructure instructions.
