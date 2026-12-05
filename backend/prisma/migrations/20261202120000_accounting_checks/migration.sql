-- General accounting, step 9a (docs/ACCOUNTING.md). Checks the service also
-- makes, kept in the database so no other path can break them.

-- A code is four digits; its first digit (1-5) gives the nature.
ALTER TABLE "Account" ADD CONSTRAINT "Account_code_check"
  CHECK ("code" ~ '^[1-5][0-9]{3}$');

-- A group holds accounts and has no ledger type.
ALTER TABLE "Account" ADD CONSTRAINT "Account_group_type_check"
  CHECK (NOT "isControlAccount" OR "accountType" IS NULL);

ALTER TABLE "FiscalYear" ADD CONSTRAINT "FiscalYear_dates_check"
  CHECK ("startDate" <= "endDate");

-- An opening balance or voucher line is a debit or a credit, never negative.
ALTER TABLE "OpeningBalance" ADD CONSTRAINT "OpeningBalance_amount_check"
  CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0));

ALTER TABLE "VoucherLine" ADD CONSTRAINT "VoucherLine_amount_check"
  CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0));
