# Application architecture

_Last updated: 2026-12-17_

This repository is the Expo/React Native management client for mobile and web. `App.tsx` and the navigators assemble authentication, the home hub, Ride Day, Events, Hotels and the Tour setup, People and Notifications screens. EAS builds the same code as three variants: Dev (`com.tourmgmt.app.dev`, `tour-mgmt-app-dev`), Test (`com.tourmgmt.app.test`, `tour-mgmt-app-test`) and Production (`com.tourmgmt.app`, `tour-mgmt-app`). Dev is built by hand from EAS `development` values and connects to the dev backend; Test is built from EAS `preview` values and connects to the test backend; Production uses EAS `production` values, with the app-reviewer route to Test. Web hosting and publication are separate from mobile delivery; see [deployment](deployment.md) and [app variants and environments](app-variants-and-environments.md).

This repository owns the static web hosting and publication infrastructure, but not the application's backend infrastructure. [tour-data-api](https://github.com/kvijay77-in/tour-data-api) owns authentication, API, data and storage resources; the client obtains a session through Amplify Auth and makes HTTP requests through `src/services/api/apiClient.ts`. Payments have their own base URL: `paymentsApi.ts` selects it per request, and the tour write guard does not apply to it because the Payments API enforces its own tour-status rules. It never directly manages the backend data stores.

The web app is hosted as a private S3 bucket behind CloudFront, published by one shared script; see the [deployment design](deployment.md) and [guide](../guides/deployment.md).

```mermaid
flowchart LR
  U[Organizer or crew] --> UI[Expo mobile or web UI]
  UI --> AUTH[Amplify Auth session]
  UI --> CTX[Tour, ride, event and notification contexts]
  CTX --> SVC[API services]
  SVC --> HTTP[tour-data-api HTTP API]
  CTX --> LOCAL[Mobile local cache and outbound queue]
  LOCAL --> SVC
```

## Authentication and backend profile

EAS selects the app identity and primary backend at build time: the `test` profile uses the Dev values in EAS `preview`, and `production` uses Prod values in EAS `production`. The Production-only reviewer username route reconfigures Amplify and the API client for the Dev reviewer profile before `signIn()`. A successful reviewer session is recorded in SecureStore; `App.tsx` restores that profile before mounting `AuthProvider`, whose first `getCurrentUser()` / `fetchAuthSession()` calls then use the matching Cognito pool. Sign-out clears the persisted marker. See [app variants and environments](app-variants-and-environments.md) for the EAS matrix and store process.

`src/navigation/RootNavigator.tsx` handles setup and auth transitions. `AppNavigator.tsx` registers permission-gated screens, while `modules.ts` defines Home/sidebar visibility and targets. `MainTabNavigator.tsx` handles Ride Day tabs. State providers live in `src/context/`; screens in `src/screens/`, reusable UI in `src/components/`, API adapters in `src/services/api/` and sync/storage in `src/services/sync/` and `src/services/database/`. `src/utils/logger.ts` centralizes logs.

## Screen layout and navigation

Home is a compact launcher: `modules.ts` groups tiles into Operations, Payments, Tour setup, People and Notifications, and `HomeScreen.tsx` lays them out 3 a row on phones (4 on wide phones, fixed-width tiles on desktop). The desktop sidebar lists the same sections. A section with no entry for the user is hidden; the **Payments** entries also depend on the [payments configuration](payments.md#permissions-and-visibility).

```mermaid
flowchart LR
  H[Home / sidebar] --> OP[Operations]
  H --> PAY[Payments]
  H --> TS[Tour setup]
  H --> PE[People]
  H --> NO[Notifications]
  PAY --> PD[Payments dashboard]
  PAY --> PE2[Payment exceptions]
  PD --> PE2
  PE2 --> POD
  PD --> PO[Payment orders]
  PO --> POD[Order details]
  PAY --> PR[Payment requests]
  PR --> PRN[New request]
  PR --> POD
  PAY --> PS[Payment settings]
  PAY --> RC[Reconciliation]
  RC --> BU[Bank uploads]
  BU --> BUP[Bank statement upload]
  BUP --> BL[Bank lines]
  RC --> BL
  BL --> POD
  RC --> ST[Settlements]
  ST --> STD[Settlement]
  STD --> POD
  PE2 --> BL
  PE2 --> STD
  RC --> RR[Reconciliation report]
  RC --> BF[Bank formats]
```

Payment screens are online-only; they never use the offline queue ([payments design](payments.md)).

Every other screen uses `src/components/common/ScreenHeader.tsx` (blue bar, title, optional tour chip, right-side `HeaderIconButton` / `HeaderTextButton`) and follows one rule:

| Kind | Presentation | Header control |
|---|---|---|
| Module opened from Home or the sidebar | Pushed stack screen | Home icon (`goHomeAction()`) |
| Drill-down, settings or inbox screen | Pushed stack screen | Back arrow (`goBack()`) |
| Short task: Change password, Change tour, Upload hotel allocations, Bank statement upload | `fullScreenModal`, slides up | ✕ on the left |

The Ride info card in Ride Day is an overlay, not a screen. New screens should follow this rule rather than drawing their own header.

The app supports iOS and Android through Expo and a narrower web experience. Mobile caches supported tour data and queues eligible operations while disconnected; web has no local database. Styling uses React Native StyleSheet and platform-specific adaptations. See [data integration](data-integration-and-offline.md), [app distribution](app-distribution.md) and [development guide](../guides/development.md).

Ride and event self-service policy resolution is centralized in `src/utils/rideSelfService.ts` and `src/utils/eventActivity.ts`; screens should use these helpers rather than duplicating inheritance rules.
