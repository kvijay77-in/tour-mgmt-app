# Events, hotels and baggage

_Last updated: 2026-12-13_

An event definition describes activities; a dated occurrence makes them available for a tour. Authorized staff scan the appropriate rider or baggage code for activities in an active occurrence, inspect its dashboard and rider progress, and reconcile baggage at the appropriate step. Crew and hotel users see only activities allowed by their assignments. Administrators manage event definitions and occurrences; Super Users can manage occurrences but not definitions. Event scanning supports the mobile offline queue subject to local readiness and later server validation.

Definitions support ordered activities, optional variants and opt-out, prerequisite activities and allowed code types; occurrence-specific adjustments must not change the definition. Event settings control whether rider registration is required and whether riders may self-serve. Registration defaults off; when it is off, every rider on the tour is treated as registered. When enabled, registration and unregistration are available only while an occurrence is `PLANNED`.

Users with the event-registration management permission can open an occurrence's Registrations screen when registration is enabled. It lists rider ID, name, registration time and source, with search and staff register/unregister actions. Changes are online-only and available only while the occurrence is `PLANNED`; other statuses are read-only. On an unregistered-rider scan rejection, show the rider-specific message without a registration shortcut: scanning requires an `ACTIVE` occurrence while registration changes require `PLANNED` (S-6).

Self-service is a gate: an explicit **Not allowed** at the event, activity, occurrence or occurrence activity override always wins. Otherwise the activity value, or else the event value, must be Allowed; the default is not allowed. Occurrences and overrides offer only *Follow definition* and *Not allowed*, so they can switch self-service off but never on. Activities that decide an applicant's status or allocate a Rider ID are always staff-only.

### Participants, dates and windows

- An event is for **tour riders** (the default) or for **applicants** ([registration](applicants-registration.md)). The choice is locked once the event has occurrences. Applicant events have no ID types, QR scanning, rider registration, linked occurrences or reconciliation.
- Events have start and end dates, required when saved. An occurrence has start and end dates inside the event dates; the end date can be changed until the occurrence is closed. Generating a date range creates one single-day occurrence per date.
- A `SINGLE` event (rider or applicant) has one occurrence, covering the event dates. It is created, as planned, when the event is saved and is not started automatically. Cancelling it is final; it is not replaced. Its ID carries no date (`EVT-REG#SINGLE#1`), so it stays valid when the event dates change; occurrences created earlier keep their dated IDs.
- While that occurrence is planned or active, its dates follow the event dates. The start date of a `SINGLE` event cannot change once any rider or user has registered, paid or had an activity recorded (cancelled records do not count). A `REPEATING` event with more than one occurrence cannot become `SINGLE`. The backend enforces these rules and answers `409`.
- An activity may have its own open and close dates inside the occurrence. An occurrence can change that window and can switch off individual choices of an input (for example a room option).
- An occurrence can be started only on a day inside its dates, and activities can be recorded only inside their window (UTC dates, enforced by the backend).

### Activity effects and inputs

An activity can have no effect or collect inputs (text, one choice, several choices, yes/no). On applicant events it can also pre-register the applicant (one such activity, first in the list), decide a status, withdraw, allocate a Rider ID or collect another applicant's ID. Applicant activities can limit which statuses may record them and can send a notification when recorded.

### Payment activities

- On tour rider and applicant events, an activity with no effect or that collects inputs can require a **payment**: amount, description and, on applicant events, the status to set on success. Enabling payment makes the activity self-service; an explicit **Not allowed** on the event, occurrence or override still pauses it. Each priced add-on is its own activity.
- The payment fields are locked once the first payment exists. Occurrence overrides cannot change them.
- Riders pay in the Rider App. Staff cannot scan or record a payment activity; they use **Record offline payment** ([Payments](payments.md)). Records created by a payment cannot be cancelled.
- Activity Log, rider progress and the event dashboard show the `PAYMENT` method with a **Paid** label, and staff offline payments as `MANUAL` with a link to the order.

### Quick controls

The Events screen lists occurrences whose dates cover today. Users who may manage occurrences can Start (on a day inside the dates), or Complete and Cancel (with an optional reason) an Active occurrence, after confirming. The controls are unavailable offline and on read-only tours. After completing, show the number of outstanding mandatory items.

Occurrences may be started, completed or cancelled, with outstanding mandatory items counted rather than silently discarded. Scans must reject disallowed code types and duplicates. Unsent offline scans may be removed locally, while submitted scans require an authorized cancellation. The occurrence dashboard has tabs: Event progress, Scan and Activity Log (shown by permission). Event progress shows completed, outstanding, opted-out and flagged activity counts; Activity Log merges server records and this device's local records and supports retry/cancel flows under the same authorization rules. Baggage reconciliation compares loading and unloading and identifies missing riders. Event dashboards can show the last saved snapshot offline with a stale-data indication.

When registration is enabled, event dashboards show the registered count and mark each unregistered rider. Show **Self** on Activity Log records and rider progress items when their method is `SELF_SERVICE`. Event dashboard activity cells do not carry a method, so they cannot show the Self label (BC-3). Users without dashboard-view permission can still see Activity Log entries captured on this device for the selected occurrence.

Administrators and Super Users manage hotels and room allocations online. Hotel details include an ID, name, city and address; an allocation may be adjusted for a rider and night. Bulk CSV upload either applies in full or reports all row errors without changing allocations. Room capacity and roommate compatibility are checked before accepting changes. Consult [events design](../design/events.md) and the backend [RBAC reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/rbac.md).
