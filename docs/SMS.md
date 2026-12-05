# SMS (Phase 12)

Text messages to guardians and staff. Built in steps:

| Step | Contents | State |
| --- | --- | --- |
| **12a** | Templates, the outbox, the background sender, the test adapter, the SMS settings and SMS log pages | **Done 2026-12-02** |
| **12b** | The seven automatic messages wired to their events; dues reminders from the dues list | **Done 2026-12-03** |
| **12c** | Bulk SMS: one text to the guardians of chosen classes, teachers and staff | **Done 2026-12-03** |
| Later | A real SMS company's adapter; SMS balance (`SmsWallet`) | Waits for the client to name the company |

Client decisions: messages are in **English** (2026-11-25). All seven automatic messages are wanted (2026-12-02); the company is not named yet.

## Pages

Sidebar group **Communication** (SMS settings, SMS log, Bulk SMS):

| Page | Needs | What it does |
| --- | --- | --- |
| SMS settings (`/sms-settings`) | `communication.read` | Shows the seven automatic messages, each switched **On** or **Off**, with its text. Shows the words it can fill in (click one to add it) and the length in characters and SMS parts. A **test box** sends a text to any mobile number (`communication.create`). It also says whether the server sends, is in test mode or is off, and when quiet hours are |
| Bulk SMS (`/sms-bulk`) | `communication.read`; sending needs `communication.create` | See [Bulk SMS](#bulk-sms) |
| SMS log (`/sms-log`) | `communication.read` | Every message of a branch, newest first, with counts per status. Filters: date range, message kind, status, and a search over the number and text. A **failed** message can be sent again and a **waiting** one cancelled (`communication.create`) |

Changing a template or switching it on or off needs `communication.update` with access to **all branches**, because templates are the same for every branch.

## The seven messages

All start **switched off**, so nothing is queued before an SMS company is set up. The texts below are the defaults; they can be changed on the page.

| Message | Default text | Goes to (step 12b) |
| --- | --- | --- |
| Student absent | `{schoolName}: {studentName} (Class {className}, Roll {roll}) was absent today, {date}. Please contact the school if this is unexpected.` | Main guardian, 30 minutes after attendance is saved if still absent; once a day |
| Fee dues reminder | `{schoolName}: Dear guardian, {studentName} has unpaid fees of Tk {amount} as of {date}. Please pay at your earliest. Thank you.` | Main guardian, by hand from the dues list |
| Fee received | `{schoolName}: Received Tk {amount} for {studentName} on {date}, receipt {receiptNo}. Thank you.` | Main guardian, when a payment is saved |
| Result published | `{schoolName}: The result of {examName} for {studentName} is published. GPA {gpa}. Please collect the report card from the school.` | Main guardian, when a result is published |
| Leave decision | `{schoolName}: Your {leaveType} from {fromDate} to {toDate} has been {decision}.` | The employee |
| New notice | `{schoolName}: {noticeTitle}. Please see the notice board for details.` | The notice's audience, when "Also send SMS" is ticked |
| Substitute class | `{schoolName}: Please take the substitute class on {date}, period {period}: {className}, {subject}.` | The substitute teacher |

**Filling the words:**
- Every template may use `{schoolName}` and `{branchName}`. Each also has its own words, listed on the page and in `backend/src/modules/sms/sms.text.ts` (`placeholders`).
- A template that uses a word its message does not know is refused (`SMS_TEMPLATE_PLACEHOLDER`, 422).
- A word without a value becomes empty.

**Length:**
- Plain English fits **160 characters** in one SMS and 153 per SMS after that.
- Bangla or any other non-English character makes it Unicode: 70, then 67.
- A text is at most 459 characters.

## When messages are made

Step 12b. Nothing is made while the message is switched **Off**. A message is made in the background: a failure there is only written to the server log and **never stops the action** that triggered it (saving attendance, a payment and so on).

| Message | Made when | To | Details |
| --- | --- | --- | --- |
| Student absent | Attendance is saved for **today** with the student absent | Main guardian | Sent **30 minutes later** (or at 08:00 in quiet hours). Setting the student back to present before then **cancels** the waiting message. At most one per student a day: a student who already has a message for the day (not cancelled) gets no second one. Saving attendance for an earlier day sends nothing |
| Fee dues reminder | The office presses **Send reminder SMS…** on Fee reports → Dues list | Main guardian | Uses the list's filters (class, month, at least, overdue only). The button first counts: students, with and without a number, total due, and a sample text. Then it sends one message per student, with that student's own amount. At most 2,000 at a time. Needs `communication.create` and `fees.read` |
| Fee received | A fee payment is saved | Main guardian | Reversals and refunds send nothing |
| Result published | An exam's results or a class's annual result is published | Main guardian | With the GPA. Students whose result is held back for unpaid fees (and not waived) get nothing |
| Leave decision | A staff leave application is approved or rejected | The employee | Student leave sends nothing |
| New notice | A notice is published with **Also send SMS** ticked on the form, or with **Publish + SMS** on the board | The notice's audience | Parents through each active student's main guardian; teachers and staff directly. The student audience has no numbers of its own. Each number gets it once. A notice scheduled for a later day is not sent |
| Substitute class | A substitute class is given | The substitute teacher | |

**The main guardian:**
- It is the guardian marked main on the student's record. Without one, it is the first guardian with a phone number.
- Employees use the phone on their employee record.

**Checking what was made:** every message is in the SMS log with its record:
- `StudentAttendance` (`<studentId>:<date>`);
- `FeePayment`, `Exam`, `AnnualResult`, `LeaveRequest`, `Notice`, `ClassRoutine`;
- `Student` for dues reminders.

The code is in `backend/src/modules/sms/sms.notify.ts`. Services take an `sms` option, and use none when a test repository is injected.

## Bulk SMS

Step 12c. Page **Communication → Bulk SMS** (`/sms-bulk`).

1. **Branch.** Choose the branch.
2. **Audience:** one or more of:
   - **Guardians**: the main guardian of each active student, of every class or of the ticked classes;
   - **Teachers**;
   - **Staff**.
3. **Text.** Write it. Only `{schoolName}` and `{branchName}` are filled in; English or Bangla (Bangla uses more SMS). A text with nothing beyond those two words cannot be sent (`SMS_BULK_NO_TEXT`).
4. **Count.** The page shows:
   - how many people were found;
   - how many numbers will get it: each number **once**, so siblings with one guardian get one SMS;
   - how many have no valid number and are left out;
   - about how many SMS in all.
5. **Send.** Confirm. At most **2,000 numbers** at a time. Quiet hours apply.

**Updates by itself:** while messages wait, **Sent before** and the SMS log look again every 15 seconds.

**Record:**
- Every send is kept as a `MessageCampaign` (name, text, audience, number of recipients). Its messages are in the SMS log as **Bulk SMS**.
- **Sent before** lists them with their counts (sent, waiting, failed, cancelled). **Cancel waiting** stops the messages not yet sent.

**Not yet:** choosing single sections (the API takes `sectionIds`, the page offers classes only), and scheduling a send for a later time.

## How messages go out

1. Something makes a message (from step 12b, or the test box). It is stored in `OutboundMessage` as **Waiting** (`QUEUED`) with the time it may go.
2. **Quiet hours:** no message goes out between **21:00 and 08:00** (Asia/Dhaka). A message made then waits until 08:00.
3. A **background sender** inside the API process runs every 30 seconds. It takes up to 50 due messages, oldest first, and sends each through the SMS adapter.
4. **Success:** **Sent**, with the time, the adapter's name and its message id.
5. **Failure:** tried again after **5 minutes**, then after **30 more minutes**. After the third failure the message is **Failed**, with the reason.
6. **"Send again"** on a failed message starts a fresh count of three tries.
7. **Stuck messages:** a message stuck in **Sending** for over 10 minutes (the server stopped mid-send) is put back to Waiting.
8. **Bad numbers:** a message for a number that is not a valid Bangladeshi mobile is stored as **Failed** ("No valid mobile number") and never sent.
   - Accepted forms: `01XXXXXXXXX`, `8801XXXXXXXXX`, `+8801XXXXXXXXX`, with spaces or dashes; the second digit after `01` must be 3–9.
   - Numbers are stored as `8801XXXXXXXXX`.

## Server setting

`SMS_PROVIDER` in `backend/.env`:

| Value | Effect |
| --- | --- |
| `test` (default outside production) | The sender runs and marks messages **Sent** with the adapter `test` and an id starting `test-`, but **no SMS leaves the server**. For trying the whole flow |
| `off` (default in production) | The sender does not run; messages stay **Waiting** |

### Adding a provider

When the client names the company:

1. Write an adapter in `backend/src/modules/sms/sms.provider.ts` with `name` and `send(to, body)`. `send` returns the company's message id and throws with a readable reason on failure.
2. Add its name to `SMS_PROVIDER` in `src/config/index.ts`, along with the company's keys as new settings.
3. Return it from `providerFor`.

Nothing else changes.

## API

Under `/api/v1/sms`:

| Method and path | Permission | Purpose |
| --- | --- | --- |
| `GET /templates` | `communication.read` | The seven templates with `placeholders`, `characters`, `parts`, `unicode` |
| `PATCH /templates/:event` | `communication.update`, all branches | `{ body?, isActive? }` |
| `GET /branches/:branchId/status` | `communication.read` | `{ provider, sending, quietHours, quietNow, counts }` |
| `GET /branches/:branchId/messages` | `communication.read` | The log, with `status`, `event`, `from`, `to`, `search`, `page`, `pageSize` (at most 100) |
| `POST /branches/:branchId/test` | `communication.create` | `{ phone, body }`: queue a test message |
| `POST /branches/:branchId/messages/:messageId/retry` | `communication.create` | Send a failed message again |
| `POST /branches/:branchId/messages/:messageId/cancel` | `communication.create` | Cancel a waiting message |
| `POST /branches/:branchId/dues-reminders` | `communication.create` and `fees.read` | `{ classId?, sectionId?, upToMonth?, overdueOnly, minDue?, send }`: count (`send: false`) or send dues reminders |
| `GET /branches/:branchId/bulk` | `communication.read` | The last 50 Bulk SMS with counts per status |
| `POST /branches/:branchId/bulk/preview` | `communication.create` | `{ audience, body }`: who it would reach (changes nothing) |
| `POST /branches/:branchId/bulk` | `communication.create` | `{ audience: { guardians, classIds, sectionIds, teachers, staff }, body, name? }` |
| `POST /branches/:branchId/bulk/:campaignId/cancel` | `communication.create` | Cancel its waiting messages |

Error codes:

- `SMS_TEMPLATE_NOT_FOUND`, `SMS_TEMPLATE_PLACEHOLDER`, `SMS_PHONE_INVALID`;
- `SMS_MESSAGE_NOT_FOUND`, `SMS_NOT_FAILED`, `SMS_NOT_QUEUED`;
- `SMS_EVENT_OFF` (dues reminders while that message is off), `SMS_TOO_MANY`;
- `SMS_BULK_NO_AUDIENCE`, `SMS_BULK_EMPTY`, `SMS_BULK_NO_TEXT`, `SMS_CAMPAIGN_NOT_FOUND`.

Other modules make automatic messages through `smsService.queue` or `queueMany(event, requests, delayMs)`. They return `null` when that message is switched off.

## Audit

Module `communication`:

- `SMS_TEMPLATE_UPDATED` (text and on/off, before and after);
- `SMS_TEST_QUEUED`;
- `SMS_RETRIED`;
- `SMS_CANCELLED`;
- `SMS_DUES_REMINDERS_QUEUED`;
- `SMS_BULK_QUEUED`, `SMS_BULK_CANCELLED`.

The messages themselves are their own record in the SMS log.

## Database

The tables `MessageTemplate`, `OutboundMessage`, `MessageCampaign` and `SmsWallet` were in the first schema and unused until now. Migration `20261202160000_sms_framework` adds:

- the enum `MessageEvent`: the seven messages and `TEST`;
- `MessageTemplate.event` and `OutboundMessage.event`;
- a partial unique index: one global template per event and channel (`MessageTemplate_global_event_key`);
- the index `OutboundMessage_branchId_event_status_idx`, for the log;
- the check `OutboundMessage_attempts_check`: at most three tries;
- the seven templates with their default English texts, all switched off.

Migration `20261203100000_bulk_sms` adds `BULK` to `MessageEvent`.

**Note:** `EmployeeAttendance.absenteeSmsSentAt` (staff attendance) is not used. A student's absence message is found through its record (`StudentAttendance`, `<studentId>:<date>`).

## Permissions

Added 2026-12-02: `communication.read`, `communication.create`, `communication.update`.

- They are in `bootstrap.json` and `bootstrap.example.json` for `SYSTEM_ADMIN`.
- They were added to the development database with a one-off script.
