# Developer guides

_Last updated: 2026-12-17_

- [Development](development.md) — local install and checks
- [Configuration](configuration.md) — environment templates and organizer setup tool
- [Release](release.md) — EAS app builds and distribution
- [EAS build and release](eas-build-and-release.md) — Test/Production profiles, credentials, store setup and release checklist
- [Firebase and push setup](firebase-push-setup.md) — Firebase project, `google-services.json`, FCM V1 key and APNs per app variant
- [Project structure](project-structure.md) — current source layout
- [Deployment](deployment.md) — prerequisites, settings and steps for the mobile and web deployment workflow, web hosting and production readiness

**Backend infrastructure is not deployed from this app.** Cognito, API, data and file-storage resources are owned by [tour-data-api](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/guides/deployment.md). This app repository separately owns only its static web hosting; the [deployment guide](deployment.md) covers it. The EAS release guide remains about mobile builds.
