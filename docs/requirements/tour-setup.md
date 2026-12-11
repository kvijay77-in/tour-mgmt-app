# Tour setup and rides

_Last updated: 2026-12-11_

Administrators create and maintain tours and their dated rides. A ride defines its route stages (Start, zero or more Pit Stops, Finish), timing, float choices and participants. Start is always first and Finish always last; both are created automatically and remain locked. Administrators can add, edit, reorder and remove only Pit Stops. Only permitted administrators can add or modify rides or close them. Ride status governs the availability of today's check-ins, Not Riding and Quit Riding; past rides remain viewable but read-only.

### Tour status

A tour moves through Planning → Provisioning → Open → Active → Completed → Archived, and can be Cancelled. **Open** is the [applicant registration](applicants-registration.md) period; organizers also continue to plan rides during it. Only Administrators see Planning, Provisioning and Cancelled tours.

Define/Update Tour offers Administrators only these changes, each confirmed first. Unsaved edits must be saved before changing status.

| From | To |
| --- | --- |
| Planning (provisioned) | Open, Cancelled |
| Planning (not provisioned) | Cancelled |
| Open | Active, back to Planning, Cancelled |
| Active | Completed, Cancelled |

A cancelled tour cannot be reinstated in the app. It is listed only when **Show cancelled** is on, and cannot be chosen as the tour to work on. Completed and cancelled tours cannot be provisioned. Archiving is not done in the app.

Rides can be added and updated while the tour is Planning, Open or Active; otherwise they are view-only.

### ID formats

Define/Update Tour shows the pre-registration ID and Rider ID formats: a default for all tours and an optional override per tour and per ID. Each format has a prefix (1–4 capital letters), a start number, a maximum and zero padding; the two prefixes of a tour must differ. Show the next IDs that will be issued. Administrators edit the formats; Super Users see them read-only. Once a tour has issued its first ID its formats cannot change. A saved tour override can be changed but not removed.

### Rider self-service settings

Tour and ride settings control whether a rider can submit a check-in from the Rider App. Defaults are inherited as follows:

| Setting | Resolution | Default when no value is stored |
| --- | --- | --- |
| Stage self check-in | Stage setting → ride setting → stage type default | Start/Finish allowed; Pit Stop not allowed |
| Self Quit Riding | Ride setting → tour setting | Not allowed |
| Self Not Riding | Start-stage setting | Not allowed; applies only while the ride is Open |

At ride and stage level, choose Default/Follow to inherit, Allowed, or Not allowed. For example, if the tour allows Self Quit Riding, a ride that follows the tour allows it; setting that ride to Not allowed overrides the tour. A Pit Stop set to Follow ride still defaults to not allowed unless the ride-level stage setting allows it.

Returning a saved ride-level setting to Default clears its stored override with `null`; omitting the field on update preserves the stored value. Stage defaults are omitted from the complete stage list sent on save. Whether that omission reliably clears a previously stored stage override must be confirmed against backend stage-replacement behavior (BC-4).

If a stored ride does not contain exactly one Start first, exactly one Finish last, and only Pit Stops between them, show a warning and block Save ride and Save All for that ride. Do not offer an in-app repair; correct the ride data in the backend, then reload it.

Ride status follows PLANNED → OPEN → STARTED → COMPLETED. Opening and starting apply to today's ride; completion is available for a started ride dated today or earlier. Define/Update Tour is web-first with a mobile fallback; a Super User can open it read-only. Provisioning is requested by the app and performed by the backend, not by this repository.

For an active ride, Administrators and Super Users can open or close any eligible pit stop; a pit-stop user can manage only their assigned stage. Show the planned opening/duration and actual opened/closed times. Consult [tour setup design](../design/tour-setup.md) for the UI flow and backend [API reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md) for contracts.

### Tour context (multiple active tours)

The backend can report more than one active tour (`GET /v1/tours/active`). The app works with one tour at a time, the *tour context*; every tour-scoped screen and API call uses it.

- **One active tour:** it becomes the tour context automatically, as before (Administrators and Super Users: only when there is no Open tour).
- **Several active tours:** right after sign-in, the user chooses one. The choice screen also sets how the tour is chosen at the next sign-in:
  - *Ask me every time*: the user chooses at every sign-in.
  - *Remember my last choice*: the most recently chosen tour is used; it changes with every switch.
  - *Make this my default tour*: this tour is always used; switching for one session does not change it.
- The remembered tour is checked at every sign-in. If it is no longer available, the setting returns to *Ask me every time* and the user chooses again.
- The setting is stored on the device per username. It is not sent to the backend.
- Offline, the remembered tour is used if it was downloaded to the device; otherwise the user chooses from the downloaded tours.
- **Change tour** in the account menu (Home, Dashboard menu for users without Home, and the web side menu) and the tour chip in the headers open the same choice screen. Switching reloads the app for the new tour and starts again at Home.
- Unsent items stay on the device under the tour they were captured for and are sent when that tour is selected again.

Administrators and Super Users see Open tours along with the Active ones, and can turn on **Show all tours** to choose a Planning or Completed tour (the backend shows Planning tours to Administrators only). When an Open tour exists, they are asked to choose at sign-in unless a tour is remembered. Open tours are listed only when online. Their remembered tour is cleared only when it is cancelled, archived or deleted. When no tour is Active or Open, Home offers them **Choose tour**.

What can be changed depends on the chosen tour:

| Tour | Allowed changes |
| --- | --- |
| Active | All, except applicant records |
| Open, or provisioned Planning | All except ride-day actions: check-ins and their cancellation, ride open/start/complete, pit stop open/close, rider exit and baggage release |
| Any other | None (read-only) |

[Applicant decisions](applicants-registration.md) and applicant activity reminders need an Open tour. Tour administration (define/update, provision) stays available in Tour Management.

The app shows these as disabled unless the tour is Active: **Ride Day**, **Ride status** and **Rider exit** (Home and side menu), and **Upload allocations** and manual room allocation in **Hotels**. **Hotel definitions** (Tour setup) stays available so hotels can be planned before the tour is Active. Ride Day stays enabled on a Completed tour to view its history. The **Night** field on the rooms list is disabled on Planning and Open tours only. They follow every tour switch and status change.
