# Handoff: tour registration workflow (plan section 5)

_Written 2026-12-10. Branch `feature-first-release` (main branch is `main`). Nothing is committed._

## The task

> Read `/home/vijaydev/tour-data-api/docs/misc/tour-registration-workflow-implementation-plan.md` and implement **section 5** ("tour-mgmt-app implementation plan") for this repo. API guide: `/home/vijaydev/tour-data-api/docs/design/api-reference.md`.

Section 5 has phases M1–M8, then 5.9 documentation. Re-read it before continuing; this file does not replace it.

## State at stop

| Phase | Status |
| --- | --- |
| M1 types, permissions, API adapters | Done |
| M2 self-service gate, write guard | Logic done. Occurrence and override controls still to change |
| M3 event editor, occurrence management | Editor done. Occurrence side not started |
| M4 Events Home quick controls | Not started |
| M5 Applicants screen | Only the status helper exists |
| M6 ID formats in Define/Update Tour | Only the API adapter exists |
| M7 Personal Codes screen | Only the API adapter and permission exist |
| M8 notifications | Only types, adapter and write-guard support exist |
| 5.9 docs | Not started |

Checks run at stop:

- `npx tsc --noEmit`: **fails with 2 errors**, both in `src/screens/events/OccurrenceManagementScreen.tsx` (lines 490 and 514). Occurrence create still sends `date`; it must send `startDate` and `endDate`.
- `npx jest src/utils src/services/api src/constants`: 26 suites, 153 tests, all pass.
- `npx eslint` on all changed and new `.ts`/`.tsx` files: clean.
- No UI was run or looked at (repo rule: no UI testing).

## Files changed

No file is left partly edited. The unfinished work is in files not yet touched.

**Modified**

- `src/types/models.ts`: participant scope, activity effects, input fields, decision options, applicant and ID-format types, new fields on Tour, event, occurrence, override and record; permissions `MANAGE_APPLICANTS`, `MANAGE_PERSONAL_CODES`
- `src/types/api.ts`: request and response types for the new endpoints
- `src/constants/roles.ts`: Administrator gets both permissions, Super User gets `MANAGE_APPLICANTS`
- `src/constants/eventMessages.ts`: messages for the new error codes
- `src/services/api/eventsApi.ts`: 422 is an expected status; `activeOn` query; `createApplicantRecord`
- `src/services/api/notificationApi.ts`: a 404 for a missing event, occurrence or activity is an error, not "notifications unavailable"
- `src/services/api/tourWriteGuard.ts`: provisioned PLANNING tour may write event paths and send applicant reminders
- `src/utils/eventActivity.ts`: gate model; `getEffectiveSelfServiceAllowedWithSource` removed (only tests used it)
- `src/utils/tourSelection.ts`: `allowsEventWrites(tour)`, **not used yet** (meant for M4)
- `src/screens/events/EventDefinitionEditorScreen.tsx`: participant scope (locked once occurrences exist), event dates, new activity settings, self-service help text
- Tests: `tourWriteGuard.test.ts`, `eventActivity.test.ts`

**New**

- `src/components/events/FormFields.tsx`: shared text field, toggle, select, status chips; `RuleSelectorField` moved here from the editor
- `src/components/events/InputFieldsEditor.tsx`, `ActivityEffectFields.tsx`
- `src/services/api/applicantsApi.ts` (includes `listAllApplicants`), `adminProfilesApi.ts`, `idSequenceApi.ts`
- `src/utils/eventEffects.ts` (effects, normalisation, editor validation), `eventWindows.ts` (windows, date-range checks, `getUtcToday`), `applicantStatus.ts` (labels, colours, transitions)
- Tests: `adminProfilesApi`, `applicantsApi`, `eventsApi`, `idSequenceApi`, `applicantStatus`, `eventEffects`, `eventWindows`, plus the shared double `src/services/api/__tests__/mockApiClient.ts`

## Constraints

- Follow `.github/AGENTS.md` and `.github/copilot-instructions.md`: functional components, `StyleSheet` only, central logger, targeted tests only, lint, flag structure changes and update `docs/guides/project-structure.md`.
- The backend (`/home/vijaydev/tour-data-api`) is already implemented and is the contract. Do not change it.
- New management screens are online-only (not through the offline sync queue), web-first with a mobile fallback (`DESKTOP_MIN_WIDTH`).
- Do not commit or push unless asked.

## Decisions and backend facts

**Self-service gate.** An explicit `false` at event, activity, occurrence or override denies. `SET_STATUS` and `ALLOCATE_RIDER_ID` always deny. Otherwise the activity value, else the event value, must be `true`. Occurrence and override can only switch off.

**Activity window.** Override, else activity, else occurrence window, then clipped to the occurrence. The backend compares **UTC** dates (occurrence start, record `timestamp[:10]`), so use `getUtcToday()` for "open now".

**Effects.** `NONE` and `CAPTURE_INPUT` work in both scopes; the other four only on `APPLICANT` events. `SET_STATUS` and `CAPTURE_INPUT` can be recorded more than once.

**Eligibility for an applicant action** (needed in M5): activity enabled for the occurrence, window open, status in `eligibleStatusesFor(activity)`, and `canTransition(status, target)`. Targets: `SET_STATUS` uses the option's `targetStatus`, `WITHDRAW_PARTICIPANT` goes to `WITHDRAWN`, `ALLOCATE_RIDER_ID` to `REGISTERED`. The server also enforces prerequisites and sequence order.

**Applicant records** use `method: 'MANUAL'`, no `typeCode`, and `participantId` = pre-registration ID. Stored records and dashboard rows put that ID in `riderId`. They need a `PLANNING`, provisioned tour. Records that changed an applicant cannot be cancelled.

**Override upsert.** A field sent as `null` is cleared, an absent field is kept. Send `opensOn`, `closesOn` and `disabledInputOptions` explicitly. Windows must be inside the occurrence dates.

**Occurrence dates** must be inside the event dates. `endDate` cannot be cleared.

**ID formats.** Only Administrators can use `/v1/admin/config/ID_SEQUENCE`; Super User reads `/v1/config` (both are in `idSequenceApi.ts`). Config IDs are `DEFAULT` (both kinds required) and `TOUR#<tourId>`. A new row accepts any `version`, such as 0. Prefix 1–4 A–Z, `startAt` ≥ 1, `startAt` ≤ `maxValue` ≤ 999999, `padLength` 0–6, the two resolved prefixes differ. Next number = `startAt` + issued count.

**TourContext** needed no change: it already passes the whole tour, including `provisionedAt`, to the write guard.

## Open issues to raise with the user

1. **Existing bug:** the backend rejects `skipped: null` ("skipped must be boolean", `event_engine.py` around line 1062, dated 2026-09-29), and `ActivityOverrideEditor` sends it whenever "Skipped" is on Inherit, so saving an override should fail with 400. Found by reading code, not reproduced. App-side fix: omit `skipped` on Inherit, or send `false` if the stored override already has a value.
2. The scan tab does not collect inputs, so a **required** input field on a tour-rider `CAPTURE_INPUT` activity would likely make scans fail. Section 5 does not cover this.
3. Allowing applicant reminders on a PLANNING tour in the write guard goes slightly beyond the plan, which mentions only event paths. Without it M8 cannot work.

## Next steps, in order

### 1. Finish M3 and the M2 controls (clears the type errors)

`src/components/events/ActivityOverrideEditor.tsx`
- Self-service: only "Follow definition" and "Not allowed" (a stored `true` shows as Follow and saves `null`); disabled with a note for staff-only effects.
- Add "opens on / closes on" overrides: placeholder from `activityWindow(occurrence, activity)`, validate with `validateDateRange` inside `occurrenceWindow(occurrence)`, send `null` when blank.
- Add option on/off chips for each input field with options; send `disabledInputOptions` as `{key: [offValues]}` or `null`.
- Hide "Allowed ID types" for applicant events. Include the new fields in the "no override set" check. Fix `skipped` (issue 1).

`src/screens/events/OccurrenceManagementScreen.tsx`
- Create: start and end date (applicant events default to the event dates; others to today, end following start). Validate inside the event dates. "Generate for date range" stays, one day per occurrence.
- Edit: end date, editable while not closed.
- `SelfServiceChoice` becomes follow / not allowed.
- `quickToggle`: send only `false` or `null` for self-service; disable the switch when `getEffectiveSelfServiceAllowed(event, activity, occurrence)` is already false.
- Applicant events: hide Scan, Registrations and the linked-occurrence picker.
- Show the date range in labels (`formatWindow(occurrenceWindow(o))`).

Other
- `src/components/events/ActivityChipList.tsx`: drop the "Allowed (this day only)" badge; add badges for changed window and limited options.
- `src/navigation/EventOccurrenceTabNavigator.tsx`: Progress and Log only for applicant events; show the date range.
- `src/screens/events/EventActivityLogTab.tsx`: P-IDs do not resolve in the name directory, so take names from `dashboard.riders` for applicant events.
- `src/screens/events/EventProgressTab.tsx`: hide reconciliation, say "applicants" in totals. Check `EventRiderCardModal` too (not yet read).
- Offline cache: `services/database/eventStore.ts` stores no `participantScope`, `startDate` or `endDate`, and filters `date = ?`. Recommended: migration v7 in `migrations.ts` adding those columns, update the mappers and date filter, and update `migrations.test.ts` (expects version 6) and `eventStore.test.ts`.

### 2. M4 quick controls

- New `src/utils/occurrenceQuickActions.ts` (`getQuickActions(occurrence, today, permissions, online)`) and test.
- `src/screens/events/EventsHomeScreen.tsx`: load with `activeOn`; Start when PLANNED and today is inside the window; Complete and Cancel (optional reason) when ACTIVE. Need `MANAGE_EVENT_OCCURRENCES`; disabled offline or when `!allowsEventWrites(tour)`; confirm with `ConfirmDialog`; show `outstandingMandatoryCount`; refresh.

### 3. M5 Applicants screen

- New `src/utils/applicantActions.ts` and test (eligibility by status, window, permission; bulk order by P-ID number).
- New `src/screens/events/ApplicantsScreen.tsx`; register in `AppNavigator.tsx`, `navigation/modules.ts` (Events), `types/navigation.ts`; link from Events Home "Manage".
- Details are in plan 5.5: status chips and search, table with detail drawer (mobile: list and modal), actions built from the APPLICANT event's ACTIVE occurrence, sequential bulk with progress and per-item results, next-Rider-ID preview, optional manual ID, non-blocking missing-personal-code warning linking to Personal Codes.

### 4. M6 ID formats

- New `src/utils/idFormat.ts` (`formatId`, `validateIdFormat`) with test, and `src/components/tour/IdFormatEditor.tsx`.
- `src/screens/admin/TourManagementScreen.tsx`: new section after the status box. Administrator edits default and tour override; Super User read-only; override read-only with a banner when `idSequenceLocked`; preview next IDs.

### 5. M7 Personal Codes

- New `src/utils/personalCode.ts` (normalise to upper case, `^[A-Z0-9]{1,20}$`, length from `getEnabledIdCodeFormat()` when SUBSTRING) with test.
- New `src/screens/admin/PersonalCodesScreen.tsx`, Administrator only (nav entry and route check). Details in plan 5.7.
- After a save, refresh the name directory so QR personal-code mapping stays current. `NameDirectoryContext` exposes no refresh yet; look at `offlineDataService.loadRiderNames`.
- Role-map assertions for both new permissions in `src/constants/__tests__`.

### 6. M8 notifications

- `src/screens/admin/NotificationRemindersScreen.tsx`: "Applicant activity" type (event, occurrence, activity, then Window open → `APPLICANT_ACTIVITY_OPEN` or Reminder → `APPLICANT_ACTIVITY_REMINDER`); show `targetCount` (`notificationId` can be null). Exclude applicant events from the existing event reminders.
- `src/utils/notificationRouting.ts`: `APPLICANT_REVIEW_PENDING` opens Applicants. Routing is by `screen` only today, so it likely needs `ruleId`. First check `notificationPushHandlers`, `NotificationsScreen` and the backend `scripts/seed_notification_rules.py` (not yet read). Add tests.

### 7. Docs (plan 5.9)

- New `docs/requirements/applicants-registration.md`.
- Update under `docs/`: `requirements/{events-hotels-baggage, tour-setup, id-codes, core-and-roles, notifications, README}.md`, `design/{events, tour-setup, rider-profile}.md`, `guides/project-structure.md`, `user-guide/README.md`, `README.md`. Refresh each `_Last updated:_` line.
- Code comments already point to `docs/design/events.md`, `tour-setup.md`, `rider-profile.md` and the new applicants requirement page, so those need the matching content.

### 8. Verify

```bash
npm run typecheck   # type errors
npm run lint        # lint
npx jest src/utils src/services src/constants   # tests for the changed areas
```

Then report the open issues above and delete this file.
