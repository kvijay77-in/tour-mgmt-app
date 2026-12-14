# Tour and ride setup design

_Last updated: 2026-12-14_

`TourManagementScreen.tsx` is the management entry point for tour and ride definitions. It uses `tourApi.ts` and `rideApi.ts` via the shared client; `RideStatusManagementScreen.tsx` handles status changes, and ride-day controls handle eligible pit-stop opening and closing. The Home registry routes permitted users to Tour Management (read-only for users who cannot edit) and Ride Status Management. Backend state controls which ride status transitions are accepted.

## Tour status

`utils/tourStatus.ts` lists the tour status changes offered on Define/Update Tour; the backend does not enforce transitions. A change sends `PUT /v1/tours` with only `tourId` and `status`, then refreshes the tour context (also done after provisioning). For Administrators the screen lists tours with `includeCancelled=true` and filters cancelled ones behind *Show cancelled*. `ArtifactsScreen` does the same listing and makes a cancelled tour view-only.

The tour form stores the tour-level `selfQuitRidingAllowed` default. Ride editing is modeled by the pure `src/utils/rideEditor.ts` helper: new drafts include locked Start and Finish stages, while only Pit Stops can be edited, moved or removed. Its serializer renumbers stages and omits inherited stage settings. `src/utils/rideSelfService.ts` supplies effective values and their sources for the editor. Ride-level Default clears a stored override with `null`; omission otherwise preserves it. A malformed stored Start/Pit Stop/Finish layout is shown as a warning and blocks both save actions until the backend data is corrected. Stage-setting replacement semantics remain to be confirmed with the backend (BC-4).

| Policy | Resolution | Default |
| --- | --- | --- |
| Stage self check-in | Stage → ride → type default | Start/Finish allowed; Pit Stop not allowed |
| Self Quit Riding | Ride → tour | Not allowed |
| Self Not Riding | Start stage | Not allowed; ride must be Open |

Example: a tour allows Self Quit Riding, and a ride follows that tour, so the effective ride value is Allowed. If the ride is explicitly Not allowed, it overrides the tour. A Pit Stop following a ride with no stage-level default remains Not allowed.

Tour dates, rides, ordered stages and ride-specific float settings are edited in the tour context, not defined by this app's infrastructure. Today's ride is selected through `TourContext.tsx` and `RideSessionContext.tsx`; past rides are presented read-only. See [tour setup requirements](../requirements/tour-setup.md) and backend [API reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md).

## ID formats

`components/tour/IdFormatEditor.tsx` sits below the tour status on Define/Update Tour. It reads the `DEFAULT` and `TOUR#<tourId>` rows of `ID_SEQUENCE` through `idSequenceApi.getTourIdSequenceRows` (admin API for Administrators, `/v1/config` for read-only users) and saves each separately with the row version. `utils/idFormat.ts` mirrors the backend rules and previews the next IDs from `preRegistrationSeq` and `riderSeq`. When `idSequenceLocked` is set, the tour's formats are read-only and a banner explains why; the default stays editable. The backend has no delete and rejects an empty override, so the editor says a saved override cannot be removed.

## Payments per tour

Administrators switch **Payments enabled** for a provisioned, non-archived tour with `components/payments/TourPaymentsSwitch.tsx`, below the tour status. It is saved through the Payments API, not with the tour; see [payments design](payments.md#per-tour-enable).

## Tour context

`TourContext.tsx` loads the active tours through `offlineDataService.loadActiveTours()` (`tourApi.getActiveTours()` accepts the `{ tours, count }` list and the legacy single-tour object) and resolves the tour context with the pure rules in `src/utils/tourSelection.ts`:

1. A tour already selected in this session is kept on refresh while it is still valid.
2. A remembered tour (`LAST` / `DEFAULT`) is used while valid; an invalid one resets the preference to `ASK`.
3. A single active tour is used without asking, unless a tour manager also has an `OPEN` tour to choose.
4. With no active tour (and, for a tour manager, no `OPEN` tour) there is no tour context.
5. Otherwise `needsSelection` is set and the user must choose.

For tour managers the `OPEN` tours come from `offlineDataService.loadOpenTours()` (`GET /v1/tours?status=OPEN`). They are not cached: the list is empty offline or on error.

For Administrators and Super Users (`canViewAllTours`), a remembered or current tour missing from the active list is looked up with `loadTour()`; it stays valid while its status is `PLANNING`, `OPEN`, `ACTIVE` or `COMPLETED`. When the lookup cannot run (offline with no cached copy), the preference is kept and the user is asked.

`tourPreferenceService.ts` stores `{ mode, tourId }` per username in SecureStore (mobile) or `localStorage` (web) via `deviceKeyValueStore.ts`.

`RootNavigator.tsx` wraps the app in `TourGate`, which waits for the first resolution, shows `TourSelectionScreen` while `needsSelection` is set, and keys the app subtree by `tourId`. A tour switch therefore remounts every tour-scoped provider and screen and starts again at Home. The switch also clears the pit-stop context and the recent check-ins list, which are not stored per tour.

`TourPicker.tsx` is shared by `TourSelectionScreen` (after sign-in; Logout is the only other action) and `ChangeTourScreen` (route `ChangeTour`, opened from the Home account menu, `AppMenu`, `SideNav` and `TourChip`). For tour managers it lists `ACTIVE` and `OPEN` tours; its *Show all tours* toggle adds the `PLANNING` and `COMPLETED` tours from `GET /v1/tours`.

The rules for a tour that is not `ACTIVE` are in `utils/tourSelection.ts`:

- *Preparation* (`OPEN`, or `PLANNING` with `provisionedAt`): everything can be changed except ride-day paths (`/checkins`, `/rides/open|start`, `/rides/{rideId}/close|checkins|self-checkins`, pit-stop open/close, rider `exit` and `baggage`). `APPLICANT_ACTIVITY` reminders and applicant actions need `OPEN`.
- *Read-only* (any other status): no changes, except that ride definitions can be saved on any `PLANNING` tour (the backend rejects them until it is provisioned).

`isTourFeatureAvailable` (`utils/tourSelection.ts`) disables Ride Day, Ride Status Management, Rider Exit (Home tiles and `SideNav`) and hotel allocation upload/manual allocation unless the tour is `ACTIVE` (Ride Day also on `COMPLETED`). `TourFeatureGate` in `AppNavigator.tsx` keeps those routes unmounted and returns to Home, covering tour switches and notification taps. Hotel allocation has no write-guard path: on a preparation tour it is blocked in the UI only.

`TourContext` registers every non-`ACTIVE` tour with `tourWriteGuard.ts`; `apiClient` refuses matching non-GET requests (`/provision` and `/archive` are always allowed) and notification sends whose body names the tour, with `ApiError` code `TOUR_READ_ONLY`. Local capture calls `assertRideDayAllowed()` (check-ins) or `assertTourWritable()` (event records) first. Home shows a read-only banner for read-only tours; `TourChip` shows the status of any non-`ACTIVE` tour.
