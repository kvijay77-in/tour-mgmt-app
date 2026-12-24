# Events and hotels design

_Last updated: 2026-12-14_

`AppNavigator.tsx` registers `Applicants`, `EventsHome`, `EventDefinitionList`, `EventDefinitionEditor`, `OccurrenceManagement`, `OccurrenceRegistrations`, `EventOccurrence` (tabbed dashboard: Event progress | Scan | Activity Log), `BaggageReconciliation`, `RiderProgress`, `HotelManagement`, `HotelDefinitions`, `HotelAllocationUpload`, `HotelAllocationAdjust` and `RiderExit` behind permission gates. The Events, Hotels (room allocation, Operations section) and Hotel definitions (hotel master list, Tour setup section) Home tiles use the same gates through `src/navigation/modules.ts`; both hotel screens need `MANAGE_HOTEL_ALLOCATIONS`.

**Events screen (`EventsHome`)**: lists the occurrences whose dates cover today (`activeOn`) grouped by event (name, location; row = date or date range and `#seq`, status badge, chevron). ACTIVE/COMPLETED rows open `EventOccurrence` when the user has at least one permitted tab; PLANNED/CANCELLED rows are disabled. PS_x/Hotel Staff see an occurrence only if an activity is available to them or they have VIEW_DASHBOARD. A compact "Manage" section (online only) links to definitions, applicants, per-event occurrences and per-occurrence registrations, by permission.

Quick controls under a row come from `getQuickActions` (`utils/occurrenceQuickActions.ts`): Start for a `PLANNED` occurrence whose window covers today's UTC date (the backend compares UTC dates), Complete and Cancel for an `ACTIVE` one. They need `MANAGE_EVENT_OCCURRENCES`, are disabled offline or when `allowsEventWrites(tour)` is false (a read-only tour), confirm through `ConfirmDialog` and reload the list afterwards.

`EventSessionContext.tsx` carries the selected event/occurrence session across screens and queue counters. `eventsApi.ts` and `hotelsApi.ts` send requests through the shared HTTP client; `eventBootstrapService.ts` loads local event data and `eventDashboardService.ts` prepares dashboard views. `eventStore.ts`, `eventRecordStore.ts` and `hotelStayStore.ts` hold mobile cached data; `eventSyncService.ts` handles supported pending event records. Hotel management and allocation changes require a live connection.

```mermaid
flowchart TD
  Home[Events Home] --> Definitions[Definitions and occurrences]
  Home --> Scan[Event scan]
  Home --> Dash[Occurrence dashboard]
  Home --> Registrations[Occurrence registrations]
  Occurrences[Occurrence management] --> Registrations
  Dash --> Progress[Rider progress]
  Dash --> Baggage[Baggage reconciliation]
  Scan --> Resolve[Resolve scanned type and rider or baggage]
  Resolve --> Validate[Check occurrence, activity and assignment]
  Validate --> Record[Record activity or queue supported offline scan]
  Home --> Hotels[Hotels: room allocations]
  Home --> HotelDefs[Hotel definitions]
```

Scanning resolves the code type before presenting an activity confirmation; a rider QR code cannot silently be used as a baggage code. Occurrence status and activity assignment limit choices. Administrators can edit definitions and occurrences; Super Users can manage occurrences; assigned crew can scan eligible activities. The UI has its own `Permission.MANAGE_EVENT_OCCURRENCES` identifier in `src/types/models.ts`; **backend permission names and semantics must be checked against [backend RBAC](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/rbac.md)** rather than treating the client identifier as a backend contract.

Event registration defaults off. When enabled, rider registration is required for event records and can be changed only while an occurrence is `PLANNED`; when disabled, every rider on the tour counts as registered.

`OccurrenceRegistrationsScreen.tsx` reads the registrations endpoint through `eventsApi.ts`, uses `NameDirectoryContext` for staff rider selection, and permits changes only online while the occurrence is `PLANNED`. Its route and entry actions are gated by `MANAGE_EVENT_REGISTRATIONS`. Expected registration failures use `getEventErrorMessage`; `EventScanTab` formats `RIDER_NOT_REGISTERED_FOR_EVENT` with the scanned rider ID. Per S-6, the scan rejection has no registration shortcut because the occurrence must be active to scan but planned to change registrations.

## Self-service gate

`getEffectiveSelfServiceAllowed` in `src/utils/eventActivity.ts` mirrors the backend and is used for display only. It is false when the event, activity, occurrence or override value is explicitly `false`, or when the activity effect is staff-only (`SET_STATUS`, `ALLOCATE_RIDER_ID`). Otherwise the activity value, else the event value, must be `true`. Occurrence and override controls therefore write only `false` or `null`, and the occurrence self-service switch is disabled when the definition or occurrence already denies. SQLite schema v5 holds the cached policy fields. Event dashboard activity cells and rider-detail timelines do not include a check-in method, so they cannot show the `Self` label there (BC-3).

## Participant scope, dates and effects

- `utils/eventEffects.ts` holds the effects and input types allowed per `participantScope`, the staff-only effects, the extension fields sent on save and the client validation of the editor.
- `utils/eventWindows.ts` resolves windows (override, else activity, else occurrence, clipped to the occurrence), validates date ranges and formats occurrence labels. "Open today" uses the UTC date.
- `EventDefinitionEditorScreen` has the scope selector (locked once occurrences exist), event dates and per-activity window, effect, decision options, eligible statuses, input fields (`InputFieldsEditor`, `ActivityEffectFields`) and notify-on-record rule.
- The editor's per-activity **Payment** section (`ActivityPaymentFields`) sets a price; a payment activity is self-service and its settings lock once a payment is started. See [payments design](payments.md#activity-payment).
- `OccurrenceManagementScreen` takes start and end dates (applicant events default to the event dates), edits the end date while open, and generates single-day windows for a range. For applicant events it hides Scan, Registrations and the linked-occurrence picker.
- `SINGLE` events: after creating the event, the editor calls `services/events/singleOccurrenceService.ts`; if that fails it opens `OccurrenceManagementScreen` with `occurrenceMissing`. The screen offers **New occurrence** only when there is none, so a cancelled one is never replaced (`utils/eventOccurrences.ts`), with the dates fixed to the event dates. Keeping the occurrence dates in step with later event date changes is the backend's job. The backend assigns `eventId#SINGLE#seq` (`dateSeq` `SINGLE#seq`) to new occurrences of `SINGLE` events and `eventId#YYYY-MM-DD#seq` to the rest; take dates from the occurrence fields, never from the ID.
- `ActivityOverrideEditor` also overrides the window and switches input options off. `utils/overrideRequest.ts` builds the request: cleared fields are sent as `null`, except `skipped`, which the backend rejects as `null`; it is omitted, or sent as `false` when a value is stored.
- On applicant events the occurrence tabs are Event progress and Activity Log only. Names in the log come from the dashboard rows, because pre-registration IDs are not in the name directory.
- Offline, SQLite schema v7 caches `participantScope` and the start and end dates, and "today" matches any day of an occurrence's window.

## Applicants

`ApplicantsScreen` (route `Applicants`, `MANAGE_APPLICANTS`, online-only) loads all applicants (`applicantsApi.listAllApplicants`), the tour's applicant events and one `ACTIVE` occurrence of each (preferring one that covers today). `utils/applicantActions.ts` derives the actions from the activities: decision options of `SET_STATUS`, `ALLOCATE_RIDER_ID` and `WITHDRAW_PARTICIPANT`, each limited to open, enabled activities and to eligible statuses with an allowed transition (`utils/applicantStatus.ts`). The backend also checks prerequisites. Actions are enabled only when `allowsApplicantWrites(tour)` is true (`OPEN`), because the backend rejects applicant records on any other status.

- **Web** (width from `DESKTOP_MIN_WIDTH`): table with status chips, search, row selection and a bulk bar; a row opens `ApplicantDetailPanel` as a side drawer.
- **Mobile:** list with the same selection; the detail panel is a full-screen sheet.
- With `MANAGE_PAYMENTS`, the detail panel, the dashboard rider pop-up and Rider progress offer **Record offline payment** for priced activities ([payments design](payments.md#offline-payments)).
- With `VIEW_PAYMENTS`, the list and detail panel show the payment status of the fee and add-ons. Payment activities are never offered as staff actions ([payments design](payments.md#existing-screens)).
- `ApplicantActionDialog` confirms, then `runApplicantAction` posts one record per applicant in pre-registration order and reports each result. Allocation shows the next Rider ID (from the tour's format and `riderSeq`), accepts a manual ID for a single applicant and warns about missing personal codes.

See [requirements](../requirements/events-hotels-baggage.md) and the [backend API reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md).

## Event dashboard data (foundation)

`GET .../dashboard` returns `{ event, occurrence, riders, records, cancelled, summary }` (ETag/304 reused); `.../dashboard/progress` returns `{ eventId, occurrenceId, records, cancelled, summary, dataVersion }` without the roster. `OccurrenceDashboardContext.tsx` holds the state for one occurrence: it loads the dashboard, polls progress every 15 s while the screen is focused, the occurrence is ACTIVE, the device is online and the data is not stale, and refetches the full dashboard when `summary.totalRiders` or the activity list differs from the roster held. Without `VIEW_DASHBOARD` no dashboard or progress call is made; only the event and occurrence are loaded.

- **Done** means COMPLETED, OPTED_OUT or FLAGGED; PENDING and QUEUED are not done. FLAGGED applies to a record with `isFlagged` (baggage scans whose timestamp precedes the rider's baggage release, from late offline sync), otherwise the record outcome is used.
- **QUEUED** is a client-only status: this device's unsynced local scans override a PENDING server status and do not change server totals.
- Activities for the stepper, filter and totals follow `summary.activities`, mapped to the event's activities and ordered by `sequenceNo`; without a summary the effective-enabled activities are used.
- Pure helpers (statuses, sorting, totals, log merging) are in `src/utils/eventProgress.ts`. Filter and sort state is shared across dashboard tabs and resets when another occurrence is opened.
- Offline, Rider progress takes the opened occurrence's statuses from the snapshot's records (`savedRiderStatuses`), as the rider pop-up does: a progress refresh updates the records, not the saved rider rows.
- The snapshot in `event_dashboard_snapshots` is `{ tourId, dashboard, reconciliation }`, where `dashboard` is the full payload with progress merged in. A stored snapshot without `dashboard.summary` (older format) is treated as not saved.

## Tabbed occurrence dashboard

`EventOccurrence` (`navigation/EventOccurrenceTabNavigator.tsx`) wraps `OccurrenceDashboardProvider` and a bottom-tab navigator. **Event progress** (`EventProgressTab`) needs `VIEW_DASHBOARD`; **Scan** (`EventScanTab`) needs `EVENT_SCAN` and an `ACTIVE` occurrence; **Activity Log** (`EventActivityLogTab`) is shown when the user has `VIEW_DASHBOARD` or `EVENT_SCAN`. `initialTab` is honoured only for a permitted tab; otherwise Event progress, then Scan, then Log.

Event progress shows a rider-ID row with a label-free stepper per activity; the activity dropdown zooms in on one activity (zoom-out button clears it), the sort toggle orders fewest-done first (zoomed: not done first), and tapping a row opens `EventRiderCardModal`. Totals come from `summary`; the reconciliation tile is on this tab.

Activity Log merges server `records[]` and `cancelled[]` with this device's local event records. It shares the same activity filter as Event progress, shows local-time rows with outcome badges (`Opted out`, `Flagged`, `Paid`, `Self`; a payment record shows its [current payment status](payments.md#existing-screens)) and sync badges for device records (`Queued`, `Failed`), and includes cancellation details (time, user, reason). Failed local records can be retried from the log; cancel/remove actions are available for scan-permitted users while the occurrence is active, except on payment records, which have **View order** instead. Users without `VIEW_DASHBOARD` see device-only records for the occurrence plus an informational note.

Scan tab keeps scanning, manual entry, confirmation and last-result feedback; recent scans and sync-issue management live in Activity Log. Activities completed by paying are not selectable ([payments design](payments.md#existing-screens)).
