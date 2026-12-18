# Project structure

_Last updated: 2026-12-14_

This is a navigational overview of the current repository, not an inventory of every file.

```text
App.tsx                 Application entry point
app.config.ts           Variant-specific Expo configuration
app.json                Static Expo configuration
metro.config.js         Expo Metro defaults; excludes deployment-only .env.web.* files from bundling
eas.json                EAS build profiles
samconfig.toml          SAM Dev/Production deployment defaults
src/
├── components/         Shared UI (including the Test ribbon), dashboard, events (progress strip, filter dropdown, rider pop-up, definition sub-editors, applicant detail and action dialog), tour (picker, ID format editor), payments (per-tour switch, status badge, timeline, filter chips, offline payment, cancel request and refund dialogs, bank line card, match dialog, bank format form, and the hooks for order links and for payment status on Applicants and event dashboards), artifacts and rider profile
├── config/             App configuration and review routing
├── constants/          Colors, roles, stages, layout and ID codes
├── context/            Auth, app config, tours, rides, events (including OccurrenceDashboardContext), offline, notifications, payments configuration
├── navigation/         Auth/root/app navigators, event occurrence tab navigator and Home module registry
├── screens/
│   ├── admin/          Tours, ride status, users, personal codes, artifacts, notifications, exit
│   ├── auth/           Setup, login and password changes
│   ├── checkin/        Scanner and check-in log
│   ├── dashboard/      Ride dashboard and ride information
│   ├── events/         Events, occurrences, ApplicantsScreen, OccurrenceRegistrationsScreen, hotels, baggage and progress
│   ├── home/           Role-aware module hub
│   ├── notifications/  Inbox
│   ├── payments/       Payments dashboard, orders, order details, requests, exceptions, reconciliation (settlements, bank uploads, lines, formats, report), settings and merchant
│   └── settings/       Sync status and advanced settings
├── services/
│   ├── api/            HTTP client and feature-specific adapters (tourUserApi.ts, applicantsApi.ts, adminProfilesApi.ts, idSequenceApi.ts, paymentsApi.ts for the separate Payments API)
│   ├── auth/           Authentication and offline credential policy
│   ├── config/         Organizer configuration and local settings
│   ├── database/       Mobile stores, web adapter and migrations
│   ├── events/         Event bootstrap and dashboards
│   ├── offline/        Offline data and retention
│   ├── push/           Push registration
│   ├── riderProfile/   Profile configuration
│   └── sync/           Outbound check-in and event delivery
├── types/              Models, payment types (payments.ts)  and navigation types
└── utils/              Permissions, validation, domain helpers (including eventRegistrations.ts, eventProgress.ts, eventEffects.ts, eventWindows.ts, applicantStatus.ts, applicantActions.ts, idFormat.ts, personalCode.ts, occurrenceQuickActions.ts, overrideRequest.ts, money.ts, idempotency.ts, paymentVisibility.ts, paymentSettingsForm.ts, paymentPresentation.ts, offlinePayment.ts, applicantPayments.ts, paymentRequests.ts, refunds.ts, paymentExceptions.ts, bankFormat.ts, bankMatching.ts, reconciliation.ts, csvExport.ts) and logger
tools/                  backend-config.mjs (EAS/web backend values), setup-link generator, web.sh (web infra deploy, publish and read-only info)
infra/                  SAM hosting template (infra/web.yaml)
Makefile                web-infra / web-publish targets
.github/workflows/      deploy.yml (manual mobile and web build/deploy; see deployment.md)
.env.web.example        Web deployment config template
docs/                   Requirements, design, guides, user guide, misc
```

See [architecture](../design/architecture.md) for responsibilities and the [deployment design](../design/deployment.md) for hosting. `samconfig.toml` supplies SAM deploy defaults for `infra/web.yaml`.

Pure helper tests live under `src/utils/__tests__/` and `src/constants/__tests__/`; API adapter and store tests under `src/services/*/__tests__/`.
