# Organization profile and logo

This is part 1 of Phase 7 step 7. The client decided on 2026-11-25 that an admin enters the logo and the address and phone details on screen (see [CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md)). Report cards, admit cards and printed reports read them from here.

## What is stored where

| Information | Where to set it |
| --- | --- |
| Organization name, legal name, email, phone, website and head office address | **Administration → Organization** (`/organization`) |
| Organization logo | Same page |
| Each branch's address, city, phone and email | **Administration → Branch management**. These fields already existed |

## Rules

- **Reading:** any signed-in user can read the profile and the logo, because they are printed on documents everyone uses.
- **Changing:** needs `system-settings.update` with an organization-wide grant (`requireGlobalBranchScope`).
  - There is no new permission. The System Admin already has this one.
- **Logo:**
  - JPEG, PNG or WebP are accepted.
  - The image is decoded and re-encoded to WebP at most 800 px, so metadata and hidden data are dropped. Transparency is kept.
  - The upload uses the same limits and checks as student photos.
- **Safe order when the logo changes:**
  1. Check the image and re-encode it.
  2. Write the file.
  3. In one transaction, create the file record, point the organization at it and mark the old file deleted.
  4. Remove the old file from disk.

  If the database step fails, the new file is removed.
- **Storage:** files are stored under `organization/logo/` with no branch, category `ORGANIZATION_LOGO`.
- **Audit (module `system-settings`, entity `Organization`):**
  - `ORGANIZATION_UPDATED`, which lists the changed fields;
  - `ORGANIZATION_LOGO_ADDED`
  - `ORGANIZATION_LOGO_REPLACED`
  - `ORGANIZATION_LOGO_REMOVED`

## Database

- Migration `20261125120000_organization_logo` adds `Organization.logoFileId`.
- It is a foreign key to `StoredFile`, with `ON DELETE RESTRICT`.

## API

These routes are under `/api/v1/organization`.

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/` | Signed in | Name, legal name, email, phone, website, address, `hasLogo` and `logoVersion` |
| PATCH | `/` | `system-settings.update` for all branches | Any of the fields; an empty optional field clears it |
| GET | `/logo` | Signed in | Streams the WebP logo with an ETag. `ORGANIZATION_LOGO_NOT_FOUND` if there is none |
| PUT | `/logo` | `system-settings.update` for all branches | Multipart field `logo` |
| DELETE | `/logo` | `system-settings.update` for all branches | Removes the logo |
| GET | `/public` | **Public** (no sign-in) | Only `name`, `hasLogo` and `logoVersion`, for the document check page `/verify`. Added 2026-12-02 |
| GET | `/public/logo` | **Public** (no sign-in) | The same logo as `/logo`. The logo already prints on every certificate and card, so it is not private |

## Code and screen

- **Backend:** module `backend/src/modules/organization`, with controller, interface, routes, service and validation files.
- **Frontend:** `features/organization` and the page `/organization`, "Administration → Organization".
  - The form sends only the fields that changed.
  - The logo uses the shared `PhotoBox`.
  - A link points to Branch management for branch addresses.

## Tests

- **Backend (`tests/unit/organization/organization.service.test.ts`):**
  - profile update, with only the changed fields and audit;
  - body validation;
  - logo add, replace and remove in the safe order;
  - the new file is dropped when the database step fails;
  - opening the logo;
  - a signed-in actor is required;
  - route wiring.
- **Frontend (`organization.types.test.ts`):** the form helpers.
- **Real database (2026-11-25),** using a temporary test that was deleted afterwards. Results:
  - The phone was updated, then restored.
  - A 1200×400 PNG was stored as an 800 px WebP with no branch.
  - Replacing the logo marked the old file deleted and removed it from disk.
  - A non-image upload was refused.
  - Removing the logo cleared it.
  - All test data was removed.
