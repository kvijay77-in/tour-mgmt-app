# Applicants and tour registration

_Last updated: 2026-12-13_

Before a tour starts, riders apply for it. Organizers review each application, and allocate Rider IDs once the tour fee is paid. This runs on an **Open tour** through an event whose participants are applicants. The event can be set up while the tour is still in provisioned Planning; an Administrator then sets the tour to Open. On any other status, applications can be viewed but not changed. See [events](events-hotels-baggage.md) for how that event is defined. The backend is the authority for statuses, eligibility and IDs.

## Statuses

Pre-registered → Confirmed, Wait-listed or Not accepted → Tour fee paid → Registered. Tour fee paid is normally set by the fee payment (see below). Wait-listed and Not accepted applicants can still be confirmed. An applicant can be Withdrawn from any status before Registered. Registered and Withdrawn are final for the application.

## Applicants screen

Administrators and Super Users have the Applicants screen (`MANAGE_APPLICANTS`), reached from Home, the web side menu and the Events screen. It is online-only and web-first, with a list on narrow screens.

- Filter by status (with counts) and search by name, pre-registration ID or Rider ID.
- Show pre-registration ID, name, status, applied and last-change dates, preferred roommate (marked **Mutual** when both chose each other), add-ons and other answers, Rider ID and a missing-personal-code warning.
- Show a **Paid** badge and the payment status for the tour fee and each paid add-on, linking to the order in [Payments](payments.md).
- Open an applicant for details, answers and status history.

## Decisions, fee and allocation

- The actions offered come from the registration event's configuration, not from fixed buttons: each decision option, Rider ID allocation and withdrawal. An action is offered only while the occurrence is Active, the activity is enabled and open today, and the applicant's status allows it.
- The tour fee and each priced add-on are payment activities. Riders pay in the Rider App; a successful fee payment moves the applicant to Tour fee paid. For a rider who pays at the desk or by bank transfer, staff use **Record offline payment** (the fixed amount, method, reference and date), which has the same effect. Payment activities are not offered as plain decisions.
- When payments are off for the tour, **Record offline payment** is still available.
- Every action is confirmed first. These records cannot be cancelled; a wrong decision is corrected with a new decision.
- Actions work on one applicant or on a selection. Bulk actions run one applicant at a time, show progress and report success or the reason for failure for each. A failure does not stop the others.
- Bulk allocation runs in pre-registration order, so Rider IDs follow application order.
- Before allocating, show the next Rider ID. A manual Rider ID can be given for a single applicant.
- A missing personal code is a warning, not a block. Administrators can go from the warning to [Personal codes](id-codes.md#personal-codes), filtered to the tour.

## Not included

Capacity limits, automatic wait-list promotion, online payment collection in this app, refunds on withdrawal and room allocation from roommate preferences are not part of this app. Refunds are made separately by an Administrator in [Payments](payments.md). A roommate choice is a preference that organizers use when allocating rooms.

See [events design](../design/events.md#applicants) and the backend [API reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md).
