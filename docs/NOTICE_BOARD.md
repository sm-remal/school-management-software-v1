# Notice board (12.5)

The school's online notice board (README §19). Staff write notices for one branch or for all branches, publish them, and read them in the app at `/notices`. The dashboard shows the latest live notices.

The `Notice` table already existed in the first schema. Migration `20261121120000_notice_board` makes these changes:

- adds `isUrgent` and `updatedAt`;
- adds database checks: a title, a body, at least one audience, and a last day after the publish date;
- changes the branch link to `RESTRICT`. Before this, deleting a branch would have turned its notices into all-branch notices.

## Fields

| Field | Rule |
| --- | --- |
| Shown in | One branch (`branchId`), or all branches (`branchId` null). Set when the notice is created and cannot be changed later. |
| Type | General, Exam, Holiday, Fee deadline, Academic news, Event |
| For (audiences) | Students, Parents, Teachers, Staff. Choose at least one; several are allowed. |
| Title / Notice | Title 3–200 characters. The notice is plain text up to 10,000 characters; line breaks are kept. |
| Attachment | One file, optional: PDF, Word, PowerPoint, Excel or image, up to 10 MB. Uses the same upload and content checks as syllabus files (see [FILE_STORAGE.md](FILE_STORAGE.md)). |
| Pinned | Shown at the top of the board |
| Urgent | Shown with a red "Urgent" label |
| Publish date | Optional. Empty means the notice goes live when it is published. A future date keeps it scheduled until that day starts in Dhaka. |
| Last day shown | Optional. The notice is shown through the end of that day in Dhaka, then counts as expired. |

## Lifecycle

`DRAFT → PUBLISHED → ARCHIVED`. The board works out a display state from the stored status and the dates:

| State | Meaning | Who sees it |
| --- | --- | --- |
| Draft | Not published | People who manage notices (see below) |
| Scheduled | Published; the publish date has not started yet | People who manage notices |
| Live | Published, started, and not past the last day | Everyone with `notices.read` for the branch |
| Expired | Published, but past the last day | People who manage notices |
| Archived | Taken off the board and kept in the records | People who manage notices |

Status actions:

- **Publish** works from Draft or Archived. If the notice has no publish date, or the date has already passed, the publish time becomes "now". It is refused (`NOTICE_EXPIRED`) when the last day has already passed.
- **Back to draft** works from Published.
- **Archive** works from Published.

Only drafts can be deleted. A published notice is archived instead, so the record and its audit history stay.

## Permissions

| Permission | Allows |
| --- | --- |
| `notices.read` | Reading live notices of the branch and all-branch notices; downloading their files |
| `notices.create` | Writing drafts; editing, attaching files to, and deleting **your own drafts** |
| `notices.update` | Editing any notice in scope (including published ones), and deleting any draft |
| `notices.publish` | Publish, back to draft, archive |

- "People who manage notices" means `notices.update` or `notices.publish` for the notice's scope. A creator also sees their own notices.
- **All-branch notices** need the permission to be organization-wide. This applies to creating, editing and publishing them. A Branch Admin can read an all-branch notice but cannot change it.
- All four permissions were added to `SYSTEM_ADMIN` in both bootstrap files and seeded. Other roles receive them through the role editor. A new `publish` column appears in the permission matrix.

## API

See the "Notice board endpoints" section in [API_DOCUMENTATION.md](API_DOCUMENTATION.md).

A list item contains: `id`, `branch` (null for all branches), `isOrganizationWide`, `type`, `audiences`, `title`, `body`, `isPinned`, `isUrgent`, `status`, `state`, `publishOn`, `expiresOn` (Dhaka dates), `publishedAt`, `file`, `createdByName`, `createdAt`, `updatedAt`, `canEdit`, `canDelete`, `canPublish`.

The list is ordered pinned first, then newest (by publish time, or by creation time for drafts). It is limited to 500 notices.

Errors:

| Code | Meaning |
| --- | --- |
| `NOTICE_NOT_FOUND` | Unknown notice, or a notice that belongs to another branch |
| `NOTICE_EDIT_FORBIDDEN` | Not your draft, and you do not hold `notices.update`; or an all-branch notice without organization-wide access |
| `NOTICE_SCOPE_FORBIDDEN` | Creating an all-branch notice without organization-wide `notices.create` |
| `NOTICE_PUBLISH_FORBIDDEN` | No `notices.publish` for this scope |
| `NOTICE_STATUS_CONFLICT` | The action is not valid from the current status |
| `NOTICE_EXPIRED` | Publishing a notice whose last day has passed |
| `NOTICE_DELETE_PUBLISHED` | Deleting a notice that is not a draft |
| `NOTICE_DATE_RANGE_INVALID` | The last day is before the publish date |
| `BRANCH_INACTIVE` | Adding a notice to an inactive branch |

Every change is audited under module `notices`:

- `NOTICE_CREATED`, `NOTICE_UPDATED`, `NOTICE_PUBLISHED`, `NOTICE_UNPUBLISHED`, `NOTICE_ARCHIVED`, `NOTICE_DELETED`;
- `NOTICE_FILE_ADDED`, `NOTICE_FILE_REPLACED`, `NOTICE_FILE_REMOVED`.

## Frontend

The `/notices` page ("Home → Notice board" in the menu, shown with `notices.read`) is `features/notices/client/notice-board.tsx`.

- **Filters:** branch (when there is more than one), status (only for people who manage notices), type, and title search.
- **Notice cards:** labels for Pinned, Urgent, type and state; the branch or "All branches"; audiences, dates and author; a download button for the attachment.
- **Form:** "Save draft". "Save and publish" appears for new notices and drafts when the user can publish. The "All branches" option is offered only with organization-wide `notices.create`. The attachment uploads after the notice is saved; if the upload fails, the notice stays saved and the message says so.

## Tests

- `backend/tests/unit/notices/notice.service.test.ts` (19 tests) covers:
  - visibility for readers, writers and editors; state filters; Dhaka dates;
  - creating notices: all-branch access, inactive branch, date range;
  - edit rights: own draft, published notice, all-branch notice, another branch;
  - publish, schedule and expired cases; archive and back to draft;
  - delete rules and file visibility; the dashboard board.
- `dashboard.service.test.ts`: the notices card target in branch and all-branches views.
- Frontend: `notice.types.test.ts` (status actions, date text), the dashboard notices card, and the navigation entry.
- Real database, checked on 2026-11-21 with a temporary script that was then deleted:
  - create and publish (live and scheduled);
  - an all-branch notice appears in another branch;
  - the dashboard card;
  - the empty-audience database check;
  - deleting a published notice is refused;
  - test rows were removed.

## Deferred

- **Student/guardian portal or mobile app:** waits for the portal decision. The audience field is already stored for this.
- **Public website notices:** part of CMS (12.6). The existing `isPublic` column is not used yet.
- **Email when a notice is published:** needs an email provider. **SMS is done (2026-12-03):** "Also send SMS" on the form or "Publish + SMS" on the board sends `{ action: "publish", sendSms: true }` to the status route. See [SMS.md](SMS.md#when-messages-are-made).
- **Read receipts** (who has read a notice).
- **More than one attachment:** one file per notice for now, using the shared attachment service. The client screenshot shows a single attachment field.
- **Rich text formatting** (bold, lists): plain text only for now.
