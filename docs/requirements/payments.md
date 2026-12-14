# Payments

_Last updated: 2026-12-14_

Organizers configure what riders pay for, follow payments, record offline payments, request payments, refund, and reconcile the money with the gateway and the bank. The backend owns every payment rule, amount and status and is the only part that talks to the payment gateway. The approved end-to-end design is the backend's [payments solution design](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/misc/payments-solution-design.md); the backend [payments requirements](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/requirements/payments.md), [API reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md) and [RBAC reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/rbac.md) are the contract.

## Scope

- Riders pay with UPI in the Rider App. This app never starts an online payment and needs no gateway module: refunds and reconciliation go through backend APIs, and provider references are shown as plain fields.
- Payment screens are **online-only** and web-first with a mobile layout, like Applicants. They do not use the offline queue.
- Amounts are entered and shown in rupees; the API uses paise.

## Access

| App permission | Backend permission | Roles | Allows |
|---|---|---|---|
| `VIEW_PAYMENTS` | `PAYMENT_VIEW` | Administrator, Super User | Dashboard, orders, order details, exports |
| `MANAGE_PAYMENTS` | `PAYMENT_MANAGE` | Administrator | Requests, offline payments, settings, merchant, per-tour enable, exceptions |
| `REFUND_PAYMENTS` | `PAYMENT_REFUND` | Administrator | Refunds |
| `RECONCILE_PAYMENTS` | `PAYMENT_RECONCILE` | Administrator | Settlements, bank uploads, bank formats and matching |

- The Payments tile on Home and in the web sidebar is shown only to users with `VIEW_PAYMENTS`, and only while payments are switched on for the platform. Payment settings stay reachable for an Administrator when payments are off.
- Actions are hidden or disabled when the user lacks the permission; the backend still enforces every rule.

## Payment settings and merchant account

- An Administrator switches payments on or off for the platform and chooses the mode (`MOCK`, `SANDBOX` or `LIVE`) from the modes the backend allows for the environment. Each change is confirmed first.
- An Administrator edits the merchant account details: merchant ID, display name, payee VPA, masked settlement account, provider and contact.
- Gateway credentials are never entered in this app. The settings screen shows **Credentials configured** for the active provider and mode, or names each missing credential, and links to the administrator guide for storing them.
- The tour setup screen offers the per-tour **Payments enabled** switch (default off).

## Event definitions

- The event definition editor has a **Payment** section per activity: enable, amount, description and, on applicant events, the status to set on success (from the statuses the backend allows).
- Payment can be enabled only on activities with no effect or that collect inputs. Enabling payment makes the activity self-service. Optional activities may still allow opt-out. Each priced add-on is its own activity.
- Once the first payment order exists for an activity, its payment fields are read-only, with a note that they are locked. Other activities stay editable.
- Occurrence overrides do not show payment fields.

## Payments dashboard and orders

- The dashboard shows totals collected, pending, failed, refunded and net for the tour, by event, activity and request, and the number of open exceptions.
- The orders list filters by status, purpose (activity or request), event and activity, participant and date, with search by name or ID and paging. It can be exported as CSV.
- Order details show the participant, purpose, amount, paid and refunded amounts, status, flags (late completion, duplicate, overpaid) and the full timeline of attempts, refunds, reversals and staff actions, with the actor of each.

## Offline payments

- For a participant and an activity (or a request), staff with `MANAGE_PAYMENTS` record an offline payment: method (cash or bank transfer), reference (UTR or receipt number) and date. The amount is shown and cannot be edited.
- This completes the activity like an online payment. It is always available, even when payments are off, and is the only way for staff to complete a payment activity.

## Payment requests

- Create a request for one or more tour riders or applicants: purpose, amount, expiry and notes. Requests are available on Open, Active and Completed tours.
- List requests with their status per participant. Cancel an unpaid request after confirming.

## Refunds

- Administrators refund all or part of a paid amount with a mandatory reason, through the gateway or recorded as made outside it (with a reference). Offline payments can only be refunded outside the gateway.
- The dialog shows the paid and already refunded amounts and does not allow more than the remainder.
- A refund never changes the activity record or the applicant status. Withdrawal does not refund.

## Exceptions

- One list shows every case that needs action: unknown payments, duplicates and overpayments, late completions, status changes that could not be applied, failed refunds, reversals and disputes, settlement mismatches and unmatched bank lines.
- Each case links to the order or bank line and can be resolved with a note. A failed gateway refund can be retried from here.

## Reconciliation

- **Settlements**: list and details of gateway settlements with gross, fees, tax and net amounts, and each payment's or refund's match result.
- **Bank uploads**: upload a bank statement CSV, choose its format, and follow the processing status. A rejected file shows all row errors and changes nothing. Duplicate files or lines are reported as skipped.
- **Bank lines**: list lines by match status; confirm suggested matches; match and unmatch manually (one line to one settlement, or one line to several offline payments); ignore a line with a reason.
- **Bank formats**: add and edit CSV formats (header names, header row, delimiter, date format, decimal separator, reference patterns). The default format is provided by the backend.
- **Report**: matched, unmatched, short and excess amounts per period, with CSV export.

## Existing screens

- **Applicants** and the event dashboards show a **Paid** badge and the payment status per participant, linking to the order.
- Users who can view payments see the current status, including **Partly refunded**, **Refunded** and **Reversed**. A participant whose payments less refunds still cover the price shows as **Paid**, for example after a duplicate payment is returned.
- Others, and anyone offline, see **Paid** on the event dashboards, meaning the activity was completed by payment.
- Activity records created by a payment show the `PAYMENT` method, and have no Cancel action. Staff cannot use **Record** or scan for a payment activity; they are directed to **Record offline payment**.

## Notifications

- Administrators receive payment exception, failed refund, reversal and bank upload notifications. They open the related order, exception or upload.
- Users with `MANAGE_PAYMENTS` send a **payment due reminder** to participants with an unpaid request or payment activity.

See [Events, hotels and baggage](events-hotels-baggage.md), [Applicants and registration](applicants-registration.md) and [Core and roles](core-and-roles.md).
