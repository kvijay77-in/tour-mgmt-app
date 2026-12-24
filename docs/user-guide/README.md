# Using the Tour Management app

_Last updated: 2026-12-14_

This guide is for organizers and staff using the app during a tour. Your organizer decides which role and tours you can access. If a tile or action is missing, ask an Administrator to check your role and assignment.

## Start here: setup and sign-in

1. Install the app using the invitation from your organizer.
2. On a new device, open the **setup link** in the invitation or choose **Scan QR code** on the setup screen. A reinstall may need the setup link again. Ask your organizer for a fresh invitation if it is missing.
3. Sign in with the username and temporary password supplied by your organizer. At first sign-in, follow the prompt to choose a new password.
4. If you cannot remember your password, choose **Forgot password** on the sign-in screen and follow the recovery prompts. To change a password while signed in, use **Change password** in the account menu.

```mermaid
flowchart LR
  Invite[Invitation] --> Setup[Open setup link or scan QR]
  Setup --> Login[Sign in]
  Login --> Password{First sign-in?}
  Password -->|Yes| New[Choose new password]
  Password -->|No| Home[Home]
  New --> Home
```

> 📸 **Screenshot:** First-time organization setup and sign-in

## Choose your work from Home

Home shows only the tasks available to you, as compact tiles grouped under **Operations** (**Ride Day**, **Events**, **Applicants**, **Hotels**) and, for organizers, **Payments**, **Tour setup**, **People** and **Notifications**. If there is only one available task, the app may open it directly. On a wide browser screen, the same tasks appear in the side menu. Use the account menu to change password, check synchronization status or sign out. The notification bell opens your inbox. Every screen has the same blue title bar: the Home icon returns to Home, the back arrow returns to the previous screen, and short tasks (change password, change tour, upload hotel allocations) open over the current screen with a ✕ to close them.

> 📸 **Screenshot:** Home tiles for an Administrator

## Administrator

### Plan tours and rides

Open **Define / Update tour** to create or update a tour and its dated rides. The tour switch controls whether riders may self check-in as Quit Riding by default. Each ride has locked Start and Finish stages; add, edit, move or remove only the Pit Stops between them. Ride and stage Self check-in controls show the resulting Allowed/Not allowed value. Start also has a Self Not Riding switch, which applies only while the ride is Open. If the editor warns that stored Start/Finish stages are missing, duplicated or misplaced, saving is blocked; ask the backend administrator to correct the ride data. **Tour status** is changed with the buttons below the status: **Open registration** (after provisioning), **Make Active**, **Mark Completed**, **Back to Planning** and **Cancel tour**. Each asks for confirmation, and completing or cancelling cannot be undone in the app. Turn on **Show cancelled** to see cancelled tours. While a tour is Open (or provisioned and still in Planning) you can plan rides, events, hotels, staff, files and messages, but check-ins, ride status, pit stops, rider exit and room allocation (upload or manual) wait until it is Active; their buttons are greyed out until then. **Change tour** lists Active and Open tours; turn on **Show all tours** for Planning or Completed ones. While there is an Open tour, you are asked to choose a tour at sign-in unless one is remembered. When no tour is Active or Open, use **Choose tour** on Home.

Use **Ride status** (under **Tour setup**) to move a ride through its available states; a closed or historical ride is not open for new check-ins. During today's ride, use **Pit Stop management** in the ride menu to open or close an eligible pit stop.

### Manage events, hotels and riders

Use **Event definitions** to set up activities, choose whether registration is required, and configure whether riders may self-serve. Registration is off by default; when off, all riders on the tour count as registered. When registration is enabled, open **Registrations** for an occurrence to search riders and register or unregister them. Changes are online-only and allowed only while the occurrence is planned; afterward the list is read-only. Activity self-service follows the event by default and can be allowed or disallowed per activity. **Not allowed** at any level wins; an occurrence or a per-activity adjustment can switch self-service off but not on. Give each event a start and end date. A single event gets its one occurrence, covering those dates, when you save it; start it from **Events** when you are ready. If it could not be created, add it with **New occurrence**. Cancelling it is final: a single event does not get another. Use **Events** to manage dated occurrences and view their progress; today's occurrences have **Start**, **Complete** and **Cancel** buttons. The dashboard shows the registered count and marks riders who are not registered. Maintain the tour's hotels in **Hotel definitions** (under **Tour setup**). In **Hotels**, choose a hotel and night to review its rooms, adjust a rider's allocation or upload an allocation file. Review all reported file errors if an upload is rejected; no partial allocation should be applied. **Rider exit** records a departure and any applicable baggage disposition. An exited rider remains visible in past progress but cannot be checked in again.

### Register riders for a tour

1. In **Define / Update tour**, provision the planned tour and check the **ID formats**. They cannot change once the first ID is issued. Choose this tour with **Change tour** → **Show all tours**.
2. In **Event definitions**, create an event for **Applicants (registration)**. Put the pre-registration activity first, then add the decisions (for example accept, wait-list, reject), the tour-fee step, any add-on or roommate questions, withdrawal and Rider ID allocation.
3. In the event's **Occurrences**, create one covering the registration period and **Start** it. Then, in **Define / Update tour**, select **Open registration**. Applications are accepted only while the tour is Open.
4. Open **Applicants** to review applications. Select one or several, choose the decision and confirm. These records cannot be cancelled; correct a decision by choosing a new one.
5. When fees are paid, mark them, then allocate Rider IDs. Failed items are listed with the reason.
6. Under **Send reminders → Applicant activity**, tell applicants that a window is open or remind those who have not responded.

**Personal codes** (under **Tour setup**) is where you add or correct riders' personal codes, which their QR codes carry. Use **Missing code only** to find riders without one.

> 📸 **Screenshot:** Applicants screen and personal codes

### Set up payments

**Payments** appears only if your organizer's system has payments set up, and it needs a connection.

1. Open **Payment settings**. Under **Merchant**, enter the account details riders pay into and your contact, then **Save merchant**.
2. Check **Gateway credentials**. It says **Credentials configured** or lists what is missing. Credentials are never entered in the app; follow the linked guide.
3. Choose the **Mode** (**MOCK** and **SANDBOX** are for testing; **LIVE** moves real money), then switch **Payments** on. You can also change the maximum amount and timing under **Limits and timing**.
4. In **Define / Update tour**, choose the tour and switch **Payments enabled** on. The tour must be provisioned.
5. In **Event definitions**, set a price on each activity riders pay for: switch on **Collect a payment** and enter the amount and a description. Make each priced add-on its own activity, and switch **Riders may self-serve** on for the event. Payment is possible on activities with no effect or that collect inputs, without required inputs or variant options. On applicant events you can also choose the status a payment sets; first limit **Eligible applicant statuses**, for example to **Confirmed** for **Tour fee paid**. Once someone has started paying for an activity, its payment settings are locked.

Each change asks you to confirm. Riders can pay only when payments are on both here and for the tour. A saved merchant value can be changed but not removed.

> 📸 **Screenshot:** Payment settings and the tour's Payments switch

### Follow payments

1. Open **Payments dashboard** and check the tour shown in the title bar. It totals what has been collected, is pending, has failed or has been refunded, by event, activity and request, and shows the number of open exceptions.
2. Choose **View orders**. Search by name, participant ID, UTR or offline reference, or open **Filters** to narrow by status, purpose, event and activity, participant ID or the date created.
3. **Export** saves the listed orders as a CSV file: a download in the browser, or the share sheet on a phone.
4. Open an order to see each payment attempt, any refunds and reversals, and a timeline of who did what.

> 📸 **Screenshot:** Payments dashboard, order list and order details

### Record cash and bank-transfer payments

Use this when somebody pays you directly. It works even while online payments are off.

1. Find the payment:
   - **Applicants:** open the applicant and look under **Payments** (while the tour is Open).
   - **Tour riders:** in **Events**, open today's occurrence and tap the rider, or open the rider's progress.
   - **Payment requests:** open the request.
2. Choose **Record offline payment**, pick **Cash** or **Bank transfer**, and enter the receipt number or UTR and the date paid. The date cannot be after today's date in UTC, so shortly after midnight in India use the previous day.
3. Check the amount, which cannot be changed, and choose **Record**. This completes the activity as an online payment would.

Staff cannot complete a paid activity any other way: it is not offered as an applicant action or for scanning. If it was already paid, the app says so and records nothing.

> 📸 **Screenshot:** Record offline payment

### See who has paid

- **Applicants:** the list and each applicant show the status of the tour fee and add-ons, such as **Paid**, **Not paid** or **Refunded**. Tap a status, or **View order**, to open the payment.
- **Events:** a paid activity shows **Paid** in the rider card, in rider progress and in the **Activity Log**. Use **View order** to open the payment. A payment record cannot be cancelled; refund the order if the money must be returned.
- **Refunds:** after money is returned, the status reads **Partly refunded**, **Refunded** or **Reversed**. If only an extra, duplicate payment was returned, it stays **Paid**. Pull down or tap refresh for the latest. Without a connection, and for Pit Stop users, Hotel Staff and Guests, event screens show **Paid**.
- **Scan:** activities that riders pay for are not listed. The screen names them; use **Record offline payment** if someone pays you directly.

Payment notifications, such as a failed refund or a processed bank statement, open the order, exception list or upload.

### Request payments and send reminders

1. Open **Payment requests** and choose **New**. The tour must be Open, Active or Completed, with payments on.
2. Choose up to 200 tour riders or applicants, enter a title, the amount each, the last day it can be paid and any notes, then **Create**. Check the total before confirming.
3. The list groups requests by title and shows who has paid. **Send reminder** reminds those who have not. To withdraw an unpaid request, choose **Cancel**.
4. To remind people about a priced activity, open **Remind about unpaid activities**. Those who can pay for it today and have not are reminded.

If creating requests fails part way, press **Create** again on the same form without changing anything, so that nobody is asked twice.

> 📸 **Screenshot:** Payment requests and the new request form

### Refund a payment

1. Open the order and choose **Refund**. If it was paid twice, pick which payment to refund.
2. Enter the amount, up to what is shown as left. Choose **Through the gateway** (UPI payments only) or **Outside the gateway** when you return the money yourself, with its UTR or receipt number. Enter a reason.
3. Check the amount in words and choose **Confirm refund**. If the app reports no answer, choose **Confirm refund** again there; it will not refund twice.

A gateway refund shows as **Pending** until the gateway confirms it. If it fails, choose **Retry refund**. A refund does not change the participant's status or activity record; do that separately if needed. Withdrawing an applicant does not refund them.

> 📸 **Screenshot:** Refund dialog and confirmation

### Work through payment exceptions

**Payment exceptions** lists cases that need you, such as a duplicate payment or a failed refund, with what to do about each. Open it from Home for all tours, or tap **Open exceptions** on the dashboard for one tour. Use **Filters** to narrow by tour or type. Choose **Open order** to see the payment, **Open bank line** or **Open settlement** where the case has one, **Retry refund** where one failed, and **Resolve** with a note once the case is dealt with. Resolving moves no money. Switch to **Resolved** to see past cases.

> 📸 **Screenshot:** Payment exceptions

### Reconcile with your bank

**Reconciliation** checks that the money the app shows really reached, or left, your bank account. Matching never moves money or changes an order.

1. Open **Reconciliation → Bank formats** once for each bank. **DEFAULT** is provided. For another layout choose **New**, enter the header names as the bank writes them, the date format and delimiter, try a description from your statement under **Test with a sample description**, then **Save**.
2. In **Bank uploads**, choose **Upload**, pick the format and the CSV file (saved as UTF-8), then **Upload**. When it is **Completed** choose **View lines**. A **Rejected** file lists every bad row and imports nothing: correct it and upload it again. If it **Failed**, upload the same file again. Lines already imported from an earlier statement are skipped.
3. In **Bank lines**, lines with a clear reference are matched for you. For a **Suggested** line, open **Suggestions**, check the entry and **Confirm**. For an **Unmatched** line choose **Match…**: a settlement, one or more bank transfers recorded by staff, or, for money paid out, a refund you made outside the gateway. The total of your choice is compared with the line; a difference is allowed and reported as short or excess.
4. **Ignore** lines that are not tour payments, giving a reason. **Unmatch** undoes a match, and **Stop ignoring** brings a line back.
5. **Settlements** shows what the gateway paid out, with fees and tax, and the orders in each. **Report** totals matched, unmatched, short and excess amounts for a period; **Export** saves its lines as a CSV file.

> 📸 **Screenshot:** Bank upload, bank lines and the report

### Manage people, files and messages

Under **People**, use **Onboard user** to invite staff, **Enable / Disable user** to control access, **Modify user** to update an account, and **Delete user** only when removal is intended. Use **Tour assignments** to give staff the right tour, event and stage access. Under **Tour setup**, **Rider profiles** determines which rider details are collected and visible; restricted details are hidden from unauthorized users. **Artifacts** manages tour files and available ride-specific files (view only for a cancelled tour). Under **Notifications**, **Announce**, **Send reminders** and **Notification rules** manage outgoing messages. Check the inbox for messages addressed to you.

> 📸 **Screenshot:** Tour setup, user onboarding and announcements

## Super User

Where payments are set up and switched on, **Payments dashboard** lets you follow them: totals, orders, order details and CSV export, as described under **Follow payments**, and **Payment exceptions** lets you view cases. **Applicants** and **Events** show who has paid, as described under **See who has paid**. You cannot record offline payments, refund, resolve exceptions, cancel requests or change payment settings.

Use **Ride Day** for progress and permitted check-ins, and **Define / Update tour** to review tour information without changing it. In **Events**, manage occurrences and scan activities; use **Applicants** to review applications, record tour fees and allocate Rider IDs; use **Hotel definitions** for the tour's hotels and **Hotels** for room allocations. You may record **Rider exit**. You cannot edit ride definitions or status, event definitions, user assignments, artifacts or outgoing notification rules and announcements; ask an Administrator for those changes.

## Pit Stop user (PS_1_USER through PS_5_USER)

Use **Ride Day** to see progress and scan riders arriving at your assigned pit-stop stage. If assigned more than one pit stop, select the active stage before scanning. From the ride menu, **Pit Stop management** lets you open or close only your assigned pit stops when eligible. You may record **Quit Riding** for a rider, but not **Not Riding** or a manual check-in. **Events** shows activities assigned to you for today; if none are assigned, contact your organizer.

## Hotel Staff

Use **Ride Day** to scan riders finishing at the Finish stage; the ride dashboard is not available to this role. In **Events**, scan activities assigned to your hotel and date, such as baggage handling. Hotel allocation management belongs to Administrators and Super Users. If you cannot see an expected activity, ask your organizer to check your assignment.

## Guest

Use the **Ride Day** dashboard to follow current and past ride progress without changing it. **Events** can show available progress, including rider progress; you cannot record check-ins or manage occurrences, hotels, baggage, people or files.

## Follow a ride on the dashboard

Open **Ride Day → Dashboard**. Each rider tile shows an ID; the legend explains stage colors. The default grid shows the latest known stage. A **Self** badge marks a latest check-in submitted by the rider. A **Float** badge means the rider will join at a later stage, not that they have arrived; **Not Riding** and **Quit Riding** have distinct colors, and **X** marks a rider who exited the tour. Stage counts include riders who passed that point.

Tap a stage to compare every rider with that stage; tap again to return to the whole ride. Sort by stage or rider ID and zoom to see more rider details where available. Tap a tile for the rider card and check-in history. Choose a past ride to look back; it is read-only. The **Log** tab lists recorded entries and, where allowed, provides a cancellation action.

> 📸 **Screenshot:** Dashboard grid (normal zoom)
>
> 📸 **Screenshot:** Stage filter, rider card and check-in log

## Record and correct check-ins

Open **Ride Day → Check-In**, confirm today's ride and stage, choose the available check-in type and scan the rider's code. Review the confirmation before moving on. At Start, organizers may mark a rider **Not Riding** before departure or **Float** to a configured later stage. After departure, eligible staff may record **Quit Riding**. Where a manual option is shown, enter the rider ID when scanning is unavailable. An unfamiliar code, ineligible rider, wrong stage or conflicting status will not be accepted.

To correct an entry, open **Ride Day → Log**, choose the entry and use **Cancel** when available, then confirm. The log marks rider-submitted entries as **Self**. **Only staff can cancel Quit Riding; before confirming, make sure the rider is safe and fit to resume.** For conflicting Start decisions, follow the **Override or Cancel** prompt; do not repeat the scan until the old decision has been cancelled. These corrections require a connection.

```mermaid
flowchart LR
  Stage[Choose ride and stage] --> Type[Choose available action]
  Type --> Scan[Scan rider code]
  Scan --> Review[Review result]
  Review -->|Accepted| Log[Log tab]
  Review -->|Conflict| Correct[Cancel or request help]
```

> 📸 **Screenshot:** Check-in scan, confirmation and cancellation

## Events, baggage and rider progress

From **Events**, select an active occurrence to view its dashboard or a rider's progress. Authorized staff choose an activity and scan the correct rider or baggage code, then confirm the result. Use **Baggage reconciliation** to review missing or unmatched movements before resolving them; do not treat a scan as a completed handover until confirmed. Available choices depend on your assignment and the occurrence's status.

> 📸 **Screenshot:** Event scan, occurrence dashboard and baggage reconciliation

## Notifications and working without a connection

Tap the bell for your **inbox**; tap a message to open the relevant screen if you have access. Administrators can send announcements, reminders and configure rules from Home. If you decline phone alerts, you can still use the inbox.

On mobile, a connection banner shows when you are offline. Previously loaded ride information can still be viewed and supported check-ins and event scans can wait on this device for delivery. The app must have been set up and data loaded before going offline. A pending action is **not yet confirmed**: when connectivity returns, open **Sync Status** to review pending or failed items and retry or verify as prompted. **Advanced Settings** on mobile (except Guest) has offline and local-content controls. Do not clear local content while work is pending. Hotel edits, user management, rider exit and Start-stage overrides need a live connection; the browser does not offer mobile offline storage.

> 📸 **Screenshot:** Offline banner, Sync Status and Advanced Settings

## Frequently asked questions

**Why is a tile missing?** Your role or tour assignment does not allow it. Ask an Administrator to check your access.

**Why won't a scan work?** Check that you selected the right ride, stage and activity, and that the rider is eligible. Try again with better lighting; if a manual option is available, use the rider ID. If the app reports a conflict, do not create a second entry.

**Why is my entry not on another phone yet?** It may still be pending on this device. Reconnect and check Sync Status. If delivery fails, show the error to your organizer rather than recording the action again.

**I changed phones or forgot my setup link.** Ask your organizer to resend the invitation. Password recovery alone does not set up a new device.

**Why can't I edit a past ride?** Past ride views are read-only. Ask an Administrator if a correction is required.
