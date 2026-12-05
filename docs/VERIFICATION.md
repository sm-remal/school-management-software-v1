# Public document check and blood groups

Both parts were approved on 2026-12-01.

## Public document check

Anyone, for example another school or an employer, can check that a printed document was really issued. No sign-in is needed.

### What can be checked

| Document | How to look it up |
| --- | --- |
| Testimonial, studentship certificate, transcript | The 8-letter verification code printed at the bottom |
| Transfer certificate (TC) | The TC number (`TC-YYYY-NNNN`) and the student ID |
| Student or staff ID card | The card number (`IDC-YYYY-NNNN`) and the student ID or employee number |

TCs have no verification code. Card and document numbers repeat across branches, so a number is only accepted together with the holder's ID. The lookup:

- ignores letter case;
- ignores spaces in a code or number;
- otherwise needs an exact match. A partial code does not match.

### What the answer shows

| Status | Meaning |
| --- | --- |
| `VALID` | Issued and still valid |
| `CANCELLED` | A certificate or TC that was cancelled |
| `REPLACED` | An ID card that was replaced after being lost or damaged |
| `EXPIRED` | A student ID card past its valid-until date (Asia/Dhaka date) |

With the status, the answer shows:

- the kind of document, its number and the issue date;
- the institution and branch;
- the holder's name;
- details: the class, section and year; for a TC also the leaving date; for a staff card the designation and department;
- for ID cards, the valid-until date.

It **does not** show the date of birth, parents, phone, address or photo. Every miss gets the same message (`VERIFICATION_NOT_FOUND`), so a wrong ID cannot be told apart from a wrong number.

### Limits

- Each client gets **10 lookups a minute** (`VERIFY_RATE_LIMITED`, HTTP 429). Guessing an 8-letter code from 32 letters is not practical at that rate.
- Answers are sent with `Cache-Control: no-store`, so a later cancellation shows at once.
- Lookups are not written to the audit log.

### API

`GET /api/v1/verify`, public. Use one of:

- `?code=APZ2GYAZ`
- `?number=TC-2026-0001&id=MUGDA-26-0001`

The response `data` has `status`, `kind` (`TESTIMONIAL`, `STUDENTSHIP`, `TRANSCRIPT`, `TRANSFER_CERTIFICATE`, `STUDENT_ID_CARD`, `STAFF_ID_CARD`), `number`, `issueDate`, `organizationName`, `branchName`, `holderName`, `detail` and `validUntil`.

### Screen

The page is **`/verify`**. It is public and is not in the dashboard menu. It has two tabs:

- **Certificate code**;
- **Number and ID**.

A link such as `/verify?code=…` or `/verify?number=…&id=…` runs the check as soon as the page opens. QR codes use these links.

The page header shows the institution's name and logo. Both come from the public routes `GET /api/v1/organization/public` (name and whether there is a logo) and `GET /api/v1/organization/public/logo`. Without a logo, only the name is shown ([ORGANIZATION.md](ORGANIZATION.md)).

### QR codes

QR codes are ready but **switched off** until the domain is final.

- **Setting:** `NEXT_PUBLIC_SITE_URL` in the frontend environment (`frontend/.env`), for example `https://example.edu.bd`. It is empty by default.
- **While it is empty or not a valid http(s) address**, no QR code is printed and everything prints as before. This way no paper carries a temporary or wrong address that would stop working later.
- **Once it is set**, every print after that carries a QR code that opens the check:
  - a testimonial or studentship certificate gets `…/verify?code=<code>`, next to the verification code at the bottom of the page;
  - a TC gets `…/verify?number=<TC no.>&id=<student ID>`, under the signatures;
  - an ID card gets `…/verify?number=<card no.>&id=<student ID or employee no.>`, on the back above the signature line.
- Documents printed before the setting was filled have no QR code. Print them again to add one. A reprint of a certificate or TC is marked "Duplicate copy"; an ID card keeps its number.
- `NEXT_PUBLIC_` values are built into the frontend, so rebuild (`npm run build`) or restart the frontend after changing it.
- Use `https://` in production. The address must open this frontend, because `/verify` is a frontend page.
- The codes are drawn in the browser with the `qrcode` package (MIT licence, added 2026-12-01 for this feature), as SVG, so they print sharply. The code is in `frontend/src/features/verification/types/verify-link.ts`.

### Later

- Fill in `NEXT_PUBLIC_SITE_URL` once hosting and the domain are decided.

## Blood groups

- Students and employees store a blood group from this list: `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`. It is stored with an ASCII minus.
- The forms use a drop-down: the student profile and the Employees form.
- The API also accepts lower case, spaces and the `−` sign, for example `ab −` becomes `AB-`. Any other value is refused.
- The database checks are `Student_blood_group_check` and `Employee_blood_group_check`.
- Staff ID cards now show the blood group, like student cards.
- Migration `20261201140000_blood_groups` adds `Employee.bloodGroup` and both checks. Every existing student blood group was empty, so no data needed fixing.
