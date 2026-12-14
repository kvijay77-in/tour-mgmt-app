# Payments design

_Last updated: 2026-12-14_

How the management app implements [Payments](../requirements/payments.md). The end-to-end design is the backend's [payments solution design](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/misc/payments-solution-design.md); the contract is the Payments section of the backend [API reference](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/api-reference.md).

## Scope and status

This app holds only the **Payment Foundation** screens. It has no Payment Integration or Gateway module: it never starts an online payment, never talks to a gateway and never holds credentials. It calls the backend, which owns every payment rule, amount and status. Riders pay in the Rider App.

| Part | State |
| --- | --- |
| API base URL, types, permissions, API adapter, money and idempotency helpers | Built (M1) |
| Payments configuration, Payments group, settings and merchant, per-tour enable | Built (M2) |
| Activity payment fields in the event editor | Built (M3) |
| Dashboard, orders and order details | Built (M4) |
| Offline payments, requests and reminders | Built (M5) |
| Refunds and exceptions | Built (M6) |
| Reconciliation and bank upload | Built (M7) |
| Paid badges, scan exclusion, notification targets | Built (M8) |
| Email fields on notification rules | Planned (M9) |

Sections about planned parts describe the agreed design, not working screens.

## Structure

| Path | Holds |
| --- | --- |
| `src/services/api/paymentsApi.ts` | Every management endpoint |
| `src/types/payments.ts` | Payment types |
| `src/context/PaymentsConfigContext.tsx` | Platform configuration and the user's access |
| `src/utils/paymentVisibility.ts` | Who sees and does what |
| `src/utils/paymentSettingsForm.ts` | Settings and merchant validation |
| `src/utils/paymentPresentation.ts` | Labels, participant and record status, timeline lines, order filters, dashboard grouping |
| `src/utils/csvExport.ts` | CSV download (web) or share sheet (mobile) |
| `src/utils/offlinePayment.ts` | What can be paid offline, the form and the request |
| `src/utils/paymentRequests.ts` | Request form, grouping and reminders |
| `src/utils/applicantPayments.ts` | An applicant's fee and add-ons with their payment status |
| `src/utils/refunds.ts`, `src/utils/paymentExceptions.ts` | Refund rules and form; exception labels and actions |
| `src/utils/bankFormat.ts`, `src/utils/bankMatching.ts`, `src/utils/reconciliation.ts` | Bank format form and reference test; match candidates and totals; labels, period and upload rules |
| `src/services/artifacts/fileHash.ts` | SHA-256 of the picked statement |
| `src/utils/money.ts`, `src/utils/idempotency.ts` | Rupee and paise conversion; idempotency keys |
| `src/screens/payments/`, `src/components/payments/` | Screens and components |

## Base URL and configuration

Payments have their own HTTP API. `apiClient` keeps two base URLs, `main` and `payments`, and `paymentsApi.ts` selects `payments` on each request.

| Variable | Source |
| --- | --- |
| `EXPO_PUBLIC_PAYMENTS_API_BASE_URL` | SSM `/tour-data-api/<env>/mgmt/payments-api-endpoint` |
| `EXPO_PUBLIC_REVIEW_PAYMENTS_API_BASE_URL` | Dev value, production package only (store reviewer) |

The reviewer route switches both URLs together. Without a payments URL, or with `EXPO_PUBLIC_USE_MOCK_DATA`, payments are **not configured** and nothing about them is shown; there is no payment mock data. The web CSP `connect-src` must include the payments API origin and the payments data bucket origin (see [deployment](deployment.md#content-security-policy)).

The tour write guard does not apply to payment calls: the Payments API enforces its own tour-status rules, and requests and refunds are allowed on completed tours.

## Payments configuration

`PaymentsConfigProvider` sits above the app navigator and reads `GET /v1/payments/config`:

- after sign-in, only for users with `VIEW_PAYMENTS`;
- when a payment screen, or tour setup with the payments switch, comes into focus;
- when the connection returns.

It holds `isConfigured`, `enabled`, `mode`, `merchantDisplayName` and the user's `access`. It is online-only and not stored on the device, because payment state must be current. A failed load means **off** and never blocks the app. After a settings or merchant save it applies the saved values directly, as the backend may serve the old ones for up to a minute.

## Permissions and visibility

| App permission | Backend permission | Roles |
| --- | --- | --- |
| `VIEW_PAYMENTS` | `PAYMENT_VIEW` | Administrator, Super User |
| `MANAGE_PAYMENTS` | `PAYMENT_MANAGE` | Administrator |
| `REFUND_PAYMENTS` | `PAYMENT_REFUND` | Administrator |
| `RECONCILE_PAYMENTS` | `PAYMENT_RECONCILE` | Administrator |

`getPaymentsAccess()` in `paymentVisibility.ts` turns the role and the configuration into access flags. Everything also needs payments configured.

| Item | Shown with | While payments are off |
| --- | --- | --- |
| Dashboard and Exceptions modules | `VIEW_PAYMENTS` | Hidden |
| Order list and order details | `VIEW_PAYMENTS` | Available (`access.view`) |
| Requests module | `MANAGE_PAYMENTS` | Hidden |
| Reconciliation module | `RECONCILE_PAYMENTS` | Hidden |
| Reconciliation screens, links from exceptions | `RECONCILE_PAYMENTS` | Available (`access.reconcile`) |
| Payment settings module | `MANAGE_PAYMENTS` | Shown, to switch payments on |
| Per-tour enable on tour setup | `MANAGE_PAYMENTS` | Shown |
| Offline payment, cancel request, reminders, resolve exception | `MANAGE_PAYMENTS` | Available |
| Refund actions | `REFUND_PAYMENTS` | Available |
| Payment section in the event editor | Users who can edit event definitions | Available; an activity's fields are read-only once it is locked |

The backend enforces every rule again. A `403` or `409` is shown with the backend message and the screen reloads.

## Screens

Payment screens are online-only and web-first with a mobile layout. They never use the offline queue. They are pushed screens with `ScreenHeader`; the modules are in the **Payments** group of `modules.ts`, which shows only modules whose screen exists.

```mermaid
flowchart TD
  Home[Home / sidebar: Payments group] --> D[PaymentsDashboard]
  Home --> SET[PaymentSettings + merchant]
  D --> OL[PaymentOrders list]
  OL --> OD[PaymentOrderDetail<br/>timeline, attempts, refunds]
  OD --> RF[Refund dialog]
  OD --> OFF[Record offline payment dialog]
  D --> RQ[PaymentRequests: create, cancel, remind]
  D --> EX[PaymentExceptions: resolve, retry refund]
  D --> REC[Reconciliation]
  REC --> STL[Settlements and details]
  REC --> BU[Bank uploads: status and row errors]
  REC --> BL[Bank lines: confirm, match, unmatch, ignore]
  REC --> BF[Bank formats]
  REC --> RPT[Report and CSV export]
  APP[Applicants / Rider progress / Activity Log] -->|Paid badge| OD
  APP --> OFF
  EDT[Event definition editor] --> PAYF[Activity Payment section]
  TS[Tour setup] --> TEN[Payments enabled for tour]
```

### Settings and merchant

`PaymentSettingsScreen` reads `GET /v1/payments/settings` and `/merchant`. Every change is confirmed and sends only the changed values.

- **Payments on** and **mode**: saved one at a time. Modes come from `allowedModes`; a saved mode outside that list keeps payments off and is flagged.
- **Limits and timing**: maximum amount (entered in rupees), session expiry, status check interval and settlement fetch hour (IST). Other settings are not edited here.
- **Merchant**: merchant ID, display name, payee VPA, masked settlement account, provider and contact. `paymentSettingsForm.ts` mirrors the backend rules. The backend cannot clear a saved value, so an emptied field is refused.
- **Gateway credentials**: read-only. Either *Credentials configured* or the missing names, with a link to the backend credentials guide.

### Per-tour enable

`TourPaymentsSwitch` sits below the tour status on Define / Update tour for provisioned tours that are not archived. It saves at once with `PUT /v1/tours/{tourId}/payments/enabled`, separately from the tour form, and keeps unsaved form edits. A tour is payable only when payments are on for both the platform and the tour.

### Activity payment

`components/events/ActivityPaymentFields.tsx` adds a **Payment** section to each activity: enable, amount (rupees), description and, on applicant events, the status set on success. The rules live in `utils/eventEffects.ts` and mirror the backend.

- **Where it shows:** on activities with effect *No effect* or *Collect inputs*, when the build has a payments API or the activity already carries a payment block. Payments need not be switched on.
- **Not payable:** required input fields or variant options, as paying collects neither. The reason is shown.
- **Self-service:** an enabled payment sends `selfServiceAllowed: true` and fixes the activity control to *Allowed*. The form warns when the event's *Riders may self-serve* is off, which pauses rider payment.
- **Status on success:** only statuses every eligible applicant status can move to, never Registered or Withdrawn. The default eligible statuses share none, so eligibility must be narrowed first.
- **Lock:** per activity, from `paymentLockedActivityIds`; other activities stay editable. The stored block is sent back unchanged. On `409 PAYMENT_LOCKED` the lock and locked payment settings are reloaded and other unsaved edits are kept.
- A switched-off payment sends no block. Occurrence overrides show and send no payment fields.

### Dashboard and orders

The routes are gated on `access.view`, not on the switch, so a screen in use does not disappear when the configuration cannot be reloaded. Only the module tile follows the switch.

- **`PaymentsDashboardScreen`** (module): for the selected tour, `GET …/payments/summary` gives the totals, the rows by activity (grouped under their event, with an event total) and by request title, and the open exception count. Event names come from the events list. **View orders** opens the list.
- **`PaymentOrdersScreen`**: status (the stored status), purpose, event and activity, participant ID, created dates and search. Chips apply at once; typed values apply on **Search** or **Apply**. The event and activity choices are the activities that have orders, from the summary. 50 orders per page with **Load more**. **Export** sends the applied filters to `GET …/payments/export`: a download on web, the share sheet (`expo-sharing`) on mobile. `expo-sharing` is loaded only on export, so an installed app without its native module still runs and reports that the export failed.
- **`PaymentOrderDetailScreen`**: amounts, flags, participant, attempts, refunds, reversals and `PaymentTimeline`. Staff are named from the app user directory; unknown actors, timeline types and codes are shown as they are.
- **Actions:** **Cancel request** (`MANAGE_PAYMENTS`, `OPEN` requests only, optional reason), also while payments are off. **Record offline payment** for a request (see below). **Refund** and **Retry refund** (see below). The exception count opens the exception list for the tour.

### Offline payments

`OfflinePaymentDialog` takes the method, reference and payment date; the amount is shown and is never sent. The date may not be after today **in UTC**, as the backend judges it. It works while payments are off. It is opened from:

| Where | Offered for | Shown when |
| --- | --- | --- |
| Applicant detail panel, **Payments** | Priced activities of the active occurrences whose eligible statuses include the applicant's (`applicantPayables`), without a paid, expired, cancelled or reversed order | Tour is `OPEN`, as for other applicant records |
| Occurrence dashboard rider pop-up, and Rider progress | A tour rider's priced activity still `PENDING` on an `ACTIVE` occurrence (`canRecordRiderPayment`) | Online |
| Order details | An `OPEN` or `IN_PROGRESS` request that has not expired | Online |

All need `MANAGE_PAYMENTS`. A payment the app has not loaded yet, for example a rider's, is refused by the backend (`ALREADY_PAID`).

```mermaid
sequenceDiagram
  participant S as Staff (Applicants / progress)
  participant UI as Offline payment dialog
  participant API as Payments Mgmt API
  S->>UI: Record offline payment (participant, activity)
  UI->>UI: show fixed amount; method, reference, date
  S->>UI: Confirm
  UI->>API: POST /v1/tours/{tourId}/payments/offline-payments + Idempotency-Key
  API-->>UI: order PAID (activity completed, status changed when configured)
  UI->>S: success; refresh applicants / progress / log
```

### Requests and reminders

- **`PaymentRequestsScreen`** (module, route gated on `access.manage`): every request of the selected tour, all pages, grouped by title with each participant's status. A row opens the order; an `OPEN` request can be cancelled.
- **`PaymentRequestCreateScreen`** (pushed screen; the form clears when the tour changes): up to 200 tour riders or applicants, title, amount, expiry date and notes. A request is payable until the end of that date on the device. The confirmation shows the total. **New** is offered on `OPEN`, `ACTIVE` and `COMPLETED` tours while payments are on.
- **Reminders:** per request title (its open, unexpired orders), and per priced activity (`{ eventId, activityId }`; the backend picks who can pay today). A reminder is sent once per confirmation and is never retried, as each call sends a new message.

### Refunds

`RefundDialog` on the order details (`REFUND_PAYMENTS`, also while payments are off) takes the amount, how the money is returned, a reference for a refund made outside the gateway, and a reason. A confirmation shows the amount in figures and words. It never changes the activity record or applicant status.

- **What can be refunded** is worked out per successful payment (`refundableAttempts`): the order amount less its successful and pending refunds. Failed refunds do not count. A duplicate payment is offered separately, and the chosen `attemptId` is always sent.
- **Idempotency:** one key per confirmed refund. When no answer arrives, the dialog stays on the confirmation so the same request and key can be sent again.
- **Retry:** a `FAILED` gateway refund is retried from the order or its exception. The endpoint takes no key, so it is sent once.

```mermaid
flowchart TD
  A[Refund on an order] --> B{REFUND_PAYMENTS?}
  B -->|No| X[No action shown]
  B -->|Yes| C{Payment made by UPI?}
  C -->|Yes| D{Mode chosen}
  C -->|No, offline| O[Outside gateway only]
  D -->|Gateway| G[Refund pending until the gateway confirms]
  D -->|Outside gateway| O
  O --> R[Reference required; succeeds at once]
  G --> F{Failed?}
  F -->|Yes| T[Retry from order or exceptions]
```

### Exceptions

`PaymentExceptionsScreen` lists cases across tours, open or resolved, filtered by tour and type, 50 per page. It is opened as a module (all tours) or from the dashboard count (that tour, with a back arrow). One list covers unknown and duplicate payments, late completions, failed refunds, reversals, settlement mismatches and unmatched bank lines; unmatched bank lines appear only to users who reconcile, when no tour is chosen.

- **Open order** where the case has one. Those who reconcile also get **Open bank line** (unmatched lines) and **Open settlement** (cases naming a settlement).
- **Resolve** (`MANAGE_PAYMENTS`) records a note and moves no money.
- **Retry refund** (`REFUND_PAYMENTS`) on an open failed refund. The case stays open until resolved.

### Reconciliation

`ReconciliationScreen` (module) leads to the screens below, all pushed screens except the upload. Routes are gated on `access.reconcile`. Reconciliation is not tied to the selected tour, and nothing in it moves money or changes an order.

| Screen | What it does |
| --- | --- |
| `SettlementsScreen`, `SettlementDetailScreen` | Gateway settlements filtered by date and bank match; gross, fees, tax, net and each payment's or refund's result, with its order |
| `BankUploadsScreen` | Uploads with status and counts |
| `BankUploadScreen` (full-screen modal) | A new upload, or the status and row errors (`RowErrorTable`) of an earlier one |
| `BankLinesScreen` | Lines filtered by status and by one of the latest uploads, 50 per page |
| `BankFormatsScreen` | List, add and edit CSV formats |
| `ReconciliationReportScreen` | Matched, unmatched, ignored, short and excess amounts of a period (this month at first), with CSV export |

**Upload.** The app computes the file's SHA-256, asks for an upload URL, puts the file as `text/csv` and reads the upload every 3 s for up to 3 minutes, then offers **Check again**. The name and the format's size limit are checked first.

```mermaid
flowchart TD
  A[Choose format] --> B[Pick the CSV]
  B --> C[Compute SHA-256]
  C --> D[POST /v1/payments/bank-uploads]
  D -->|BANK_FILE_DUPLICATE| E[Already uploaded: link to earlier upload]
  D --> F[PUT the file to the presigned URL]
  F --> G[Poll the upload]
  G -->|COMPLETED| H[Show counts]
  G -->|REJECTED| I[Show row errors; nothing applied]
  G -->|FAILED| J[Upload again to import the rest]
```

**Bank lines.** A line opened from an exception is shown alone; there is no endpoint for one line, so the upload's pages are read until it is found. Suggestions are alternatives, each of the line's amount: **Confirm** matches one. A suggestion or match is described (from its settlement or order) when the line's section is opened. **Unmatch** also returns an ignored line.

**Manual match** (`MatchBankLineDialog`). A credit takes one settlement not yet matched, or up to 50 offline bank transfers; a debit takes one refund made outside the gateway. Transfers and refunds are found in the orders of one tour (100 per page, with search), as the API lists no candidates; those another line already has are refused by the backend. The selected total is shown against the line amount, and a difference is allowed.

**Bank formats.** `bankFormat.ts` mirrors the backend rules. A new format starts as a copy of `DEFAULT` and may not reuse an ID, as saving replaces the whole format. `maxFileBytes` is kept, not edited. The sample test runs the patterns as JavaScript expressions, which the backend runs as Python ones: a pattern using syntax of only one of them is refused.


### Existing screens

**Applicants** (`VIEW_PAYMENTS`, also while payments are off). `useApplicantOrders` reads the activity orders of the tour's applicant events (all pages) each time the screen reloads. `applicantPaymentLines` gives one line per order, plus one per priced activity still payable without an order.

- The list and the detail panel show each line's status badge: the [participant status](#participant-status) of the order, or **Not paid**. A badge, and **View order** in the panel, open the order.
- When the status cannot be loaded, the panel says so, nothing is shown as unpaid, and the rest of the screen works.

**Event dashboards.** A record is a payment record when its method is `PAYMENT` (online) or it has a `paymentOrderId` (offline, method `MANUAL`); `isPaymentRecord` in `eventProgress.ts`.

| Where | Shows |
| --- | --- |
| Rider pop-up (Event progress, Activity Log) | Payment badge and **View order** |
| Activity Log rows | Payment badge and **View order**; never a Cancel |
| Rider progress | Payment badge and **View order** |

Order links need `VIEW_PAYMENTS` and a connection (`useOpenPaymentOrder`).

The badge reads **Paid** unless money was taken back. A refund or reversal changes no record, so `useRecordPaymentStatuses` reads the orders of the event (dashboards, shared by their tabs) or of the participant (Rider progress) and matches them by `paymentOrderId`.

- **Needs** `VIEW_PAYMENTS`, a connection and at least one payment record.
- **Loads** when the screen comes into focus, on a manual refresh and when a new payment record appears. It is left out of the 15 s progress poll, as the backend reads each listed order separately.
- **Otherwise**, or when loading fails, the badge reads **Paid**. Pit Stop users, Hotel Staff and Guests have no `PAYMENT_VIEW` in the backend.

**Offline,** Rider progress marks payment records from the saved dashboard of the occurrence it was opened from. Nothing extra is stored for this.

### Participant status

`participantPaymentStatus` (`paymentPresentation.ts`) is the order's display status, except that `PARTLY_REFUNDED` shows as **Paid** while the paid amount less refunds still covers the price, as after a duplicate payment is returned. Order lists and details show the backend status.

**No staff records.** An activity with payment enabled (`isPaymentActivity`) is left out of the applicant actions and of the Scan tab's activities, also offline, so no scan is queued that the backend would refuse (`USE_OFFLINE_PAYMENT`). The Scan tab names the activities left out. A scan already queued when the price was set is rejected and listed under **Sync issues**.

**Notifications.** The targets `PaymentOrderDetail` (`tourId`, `orderId`), `PaymentExceptions` (optional `tourId`) and `BankUploads` (optional `uploadId`, which opens that upload) are routed by `notificationRouting.ts` from `target.params`. A missing required value opens the inbox.

Email fields on notification rules are planned (M9).

## Amounts

The API uses integer paise in INR. People enter rupees: `rupeesToPaise` converts the typed digits without floating-point arithmetic, and accepts plain digits or Indian grouping with at most two decimals. `formatPaise` shows `₹1,23,456.78`. Confirmations repeat the amount.

## Errors and retries

`paymentsApi.ts` returns an outcome: success, or an error with the backend `code`, `message` and `details`. `400`, `403`, `404`, `409`, `422` and the gateway codes are outcomes; network and other server failures throw.

Orders, offline payments, requests and refunds take an `Idempotency-Key`: the screen creates one per confirmed action (`createIdempotencyKey`) and passes the same key on every retry of that action.
