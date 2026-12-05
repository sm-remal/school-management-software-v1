# Student and staff ID cards

This covers roadmap task 11.6. The defaults were approved on 2026-12-01. The client has not given a card design yet, so the cards use a plain white layout with a green band (`#0f5132`). The colour is set in `frontend/src/features/id-cards/types/id-card.types.ts`.

## Who gets a card

| Card | Who | Valid until |
| --- | --- | --- |
| Student card | An `ACTIVE` student with an `ACTIVE` enrollment in the chosen academic year | The last day of that academic year |
| Staff card | An `ACTIVE` employee | No expiry date is printed |

## What the card shows

The cards are CR80 size (54 × 86 mm) and portrait. Text is in English. A student's Bangla name, if recorded, is printed under the English name.

| Side | Student card | Staff card |
| --- | --- | --- |
| Front | Logo, institution and branch name, "Student ID card", photo, name, student ID, class, section, roll, academic year, blood group | Logo, institution and branch name, "Staff ID card", photo, name, employee number, designation, department, blood group |
| Back | Father's name, guardian phone, present address (or permanent address if there is none), valid-until date | Phone, joining date |
| Both | Card number in the bottom band, with "DUPLICATE" on a replacement card; "If found, please return to" the branch address and phone; a **Head of institution** signature line | Same |

- **Guardian phone:** the primary guardian's phone. If that is missing, the father's phone, then any guardian's phone.
- **No photo:** the card still prints, with an empty photo box. The list shows **No photo** so photos can be added first.
- Staff blood groups were added on 2026-12-01 (see [VERIFICATION.md](VERIFICATION.md#blood-groups)).
- A card can be checked on the public page `/verify` with its number and the holder's ID (see [VERIFICATION.md](VERIFICATION.md)). Once `NEXT_PUBLIC_SITE_URL` is set, the back of each card carries a QR code for this check (see [VERIFICATION.md](VERIFICATION.md#qr-codes)).

## Printing

- Choose students by academic year, class and optionally section. Choose staff from the active staff list. Tick the cards to print. One print can hold up to 100 cards.
- The print window shows A4 sheets with nine cards each (3 × 3). Each front sheet is followed by its back sheet. On the back sheet each row is in reverse order, so the backs line up when the sheet is printed on both sides and flipped on the long edge. Dashed lines mark where to cut.
- In the print dialog, turn on **Background graphics** so the colour bands print.
- Photos and the logo are put into the page itself, so the print does not depend on later requests.

> The approved defaults said eight cards per page (2 × 4). Four rows of portrait CR80 cards (4 × 86 mm) do not fit on A4, so the layout uses 3 × 3.

## Numbers, reprints and replacements

- Card numbers are `IDC-YYYY-NNNN` per branch, using the `ID_CARD` sequence. The year is the year the card is first printed.
- A student has **one current card per academic year**, and a staff member one current card. The first print creates the card and its number.
- **Printing again** keeps the same number and adds to the print count. Every print refreshes what the card shows (for example a new section or photo), and the card keeps a snapshot of what it printed last.
- **Lost or damaged card:** **Replace** asks for a reason. The old card stops being current, and a new card is made with a new number, marked **DUPLICATE**. After replacing, **Print now** prints it.
- A new academic year gives a student a new card with a new number.

## Data

Migration `20261201120000_id_cards` adds:

- the enum `IdCardHolder` (`STUDENT`, `EMPLOYEE`);
- the table `IdCard`, with the card number, holder, academic year (students only), valid-until date, duplicate flag, last snapshot, print count, issuer and replacement fields.

The certificate tables (`DocumentRequest` / `DocumentIssue`) were not used, because a document request must belong to a student and staff cards have none.

| Database rule | What it does |
| --- | --- |
| `IdCard_holder_check` | A student card has a student and an academic year and no employee; a staff card has only an employee |
| `IdCard_print_check` | The print count is not negative |
| `IdCard_replace_check` | A replaced card has a replacement time and a reason |
| `IdCard_student_current_key` | One current card per student per academic year (partial unique index) |
| `IdCard_employee_current_key` | One current card per employee (partial unique index) |
| `IdCard_branch_refs_check` | The student, employee and academic year belong to the card's branch (trigger) |
| `IdCard_branchId_cardNo_key` | Card numbers are unique within a branch |

The student, employee and academic year cannot be deleted while a card refers to them.

If two people print the same new card at the same moment, one of them gets `ID_CARD_BUSY` and can simply try again.

## Staff photos

Staff photos were added in the same step. Upload, change or remove them in the edit form on the **Employees** page. They follow the same rules as student photos (see [FILE_STORAGE.md](FILE_STORAGE.md)). Files are stored under `employees/<branchId>/profiles/`, and the audit actions are `EMPLOYEE_PHOTO_ADDED`, `EMPLOYEE_PHOTO_REPLACED` and `EMPLOYEE_PHOTO_REMOVED`.

## Permissions and audit

No new permission was added.

| Action | Student cards | Staff cards |
| --- | --- | --- |
| See the list | `students.read` | `employees.read` |
| Print, reprint, replace | `students.update` | `employees.update` |

The audit actions are:

- `ID_CARD_PRINTED`: one event per print for the new cards, listing their numbers;
- `ID_CARD_REPRINTED`: one event per print for the cards printed again;
- `ID_CARD_REPLACED`: with the old number, the new number and the reason.

Student card events are in the `students` module and staff card events in the `employees` module.

## API

The routes are under `/api/v1/id-cards/branches/:branchId`:

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /students?academicYearId=&classId=&sectionId=` | `students.read` | All filters are optional. Without a year, the current year is used. Returns the year (with `validUntil`) and each student's photo flag and current card |
| `POST /students/print` | `students.update` | `{ academicYearId?, studentIds }` (1–100). Returns the cards to print, each with `holderId`, `hasPhoto`, `printCount` and the `snapshot` |
| `POST /students/cards/:cardId/replace` | `students.update` | `{ reason }` (3–500 characters). Returns the new card |
| `GET /employees` | `employees.read` | Active staff with their photo flag and current card |
| `POST /employees/print` | `employees.update` | `{ employeeIds }` (1–100) |
| `POST /employees/cards/:cardId/replace` | `employees.update` | `{ reason }` |

| Error code | When |
| --- | --- |
| `ID_CARD_NOT_ALLOWED` | A chosen student is not active in the year, or a chosen staff member is not active |
| `ID_CARD_TOO_MANY` | More than 100 cards in one print |
| `ID_CARD_NOT_FOUND` | The card is not in this branch or is the other kind |
| `ID_CARD_REPLACED` | The card was already replaced |
| `ID_CARD_BUSY` | Someone else printed the same new card at the same moment |
| `ACADEMIC_YEAR_NOT_FOUND` | The year is not in this branch, or the branch has no current year |

The staff photo routes are under `/api/v1/employees/branches/:branchId/:employeeId/photo`:

- `GET` needs `employees.read`;
- `PUT` (multipart field `photo`) and `DELETE` need `employees.update`.

## Screen

The page is **Students → ID cards** (`/id-cards`). It has a branch selector and two tabs:

- **Students**: academic year, class and section filters; a list with photo and card status; tick and print; replace a card.
- **Staff**: shown only with `employees.read`. It has a search box, a list, and the same print and replace buttons.

## Later

- The client's own card design (colours, layout, Bangla text).
- Fill in `NEXT_PUBLIC_SITE_URL` once the domain is known, so the QR codes print.
- Guardian cards, if the client wants them.
