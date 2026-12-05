-- Integrity hardening for the multi-branch ERP.
-- These constraints intentionally live in a tracked Prisma migration because
-- Prisma schema syntax cannot express partial indexes, cross-row checks, or
-- immutable audit triggers.

-- ---------------------------------------------------------------------------
-- NULL-aware and conditional uniqueness
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "UserRole_global_user_role_key"
ON "UserRole" ("userId", "roleId")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "UserBranch_one_default_per_user_key"
ON "UserBranch" ("userId")
WHERE "isDefault" = true;

CREATE UNIQUE INDEX "SystemSetting_global_org_key_key"
ON "SystemSetting" ("organizationId", "key")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "AcademicYear_one_current_per_branch_key"
ON "AcademicYear" ("branchId")
WHERE "isCurrent" = true;

CREATE UNIQUE INDEX "Enrollment_one_active_per_student_key"
ON "Enrollment" ("studentId")
WHERE "status" IN ('ACTIVE', 'TRANSFER_PENDING');

CREATE UNIQUE INDEX "StudentTransfer_one_open_per_student_key"
ON "StudentTransfer" ("studentId")
WHERE "status" IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED');

CREATE UNIQUE INDEX "ExamType_branchId_code_key"
ON "ExamType" ("branchId", "code");

CREATE UNIQUE INDEX "ExamType_global_code_key"
ON "ExamType" ("code")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "FeeCategory_global_code_key"
ON "FeeCategory" ("code")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "LeaveType_global_code_key"
ON "LeaveType" ("code")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "CmsPage_global_slug_key"
ON "CmsPage" ("slug")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "CmsArticle_global_slug_key"
ON "CmsArticle" ("slug")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "IntegrationConfig_global_provider_key_key"
ON "IntegrationConfig" ("provider", "key")
WHERE "branchId" IS NULL;

-- A payment can be split across multiple installments of the same invoice.
DROP INDEX "FeePaymentAllocation_paymentId_invoiceId_key";
CREATE UNIQUE INDEX "FeePaymentAllocation_paymentId_invoiceId_installmentId_key"
ON "FeePaymentAllocation" ("paymentId", "invoiceId", "installmentId");
CREATE UNIQUE INDEX "FeePaymentAllocation_invoice_level_key"
ON "FeePaymentAllocation" ("paymentId", "invoiceId")
WHERE "installmentId" IS NULL;

-- Regular timetable conflicts.
CREATE UNIQUE INDEX "ClassRoutine_regular_section_slot_key"
ON "ClassRoutine" ("academicYearId", "sectionId", "dayOfWeek", "periodId")
WHERE "substituteDate" IS NULL;

CREATE UNIQUE INDEX "ClassRoutine_regular_teacher_slot_key"
ON "ClassRoutine" ("academicYearId", "teacherEmployeeId", "dayOfWeek", "periodId")
WHERE "substituteDate" IS NULL AND "teacherEmployeeId" IS NOT NULL;

-- One-off substitution conflicts.
CREATE UNIQUE INDEX "ClassRoutine_substitute_section_slot_key"
ON "ClassRoutine" ("sectionId", "substituteDate", "periodId")
WHERE "substituteDate" IS NOT NULL;

CREATE UNIQUE INDEX "ClassRoutine_substitute_teacher_slot_key"
ON "ClassRoutine" ("teacherEmployeeId", "substituteDate", "periodId")
WHERE "substituteDate" IS NOT NULL AND "teacherEmployeeId" IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Domain CHECK constraints
-- ---------------------------------------------------------------------------
ALTER TABLE "AcademicYear"
  ADD CONSTRAINT "AcademicYear_date_range_check" CHECK ("startDate" <= "endDate");

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_date_range_check" CHECK ("endDate" IS NULL OR "startDate" <= "endDate");

ALTER TABLE "StudentLeave"
  ADD CONSTRAINT "StudentLeave_date_range_check" CHECK ("fromDate" <= "toDate");

ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "LeaveRequest_date_range_check" CHECK ("fromDate" <= "toDate");

ALTER TABLE "CalendarEvent"
  ADD CONSTRAINT "CalendarEvent_date_range_check" CHECK ("startDate" <= "endDate");

ALTER TABLE "SalaryStructure"
  ADD CONSTRAINT "SalaryStructure_date_range_check" CHECK ("effectiveTo" IS NULL OR "effectiveFrom" IS NULL OR "effectiveFrom" <= "effectiveTo");

ALTER TABLE "SalaryAssignment"
  ADD CONSTRAINT "SalaryAssignment_date_range_check" CHECK ("effectiveTo" IS NULL OR "effectiveFrom" <= "effectiveTo");

ALTER TABLE "GradingScale"
  ADD CONSTRAINT "GradingScale_date_range_check" CHECK ("effectiveTo" IS NULL OR "effectiveFrom" IS NULL OR "effectiveFrom" <= "effectiveTo");

ALTER TABLE "GradeBand"
  ADD CONSTRAINT "GradeBand_percent_range_check" CHECK (
    "minPercent" >= 0 AND "maxPercent" <= 100 AND "minPercent" <= "maxPercent"
  ),
  ADD CONSTRAINT "GradeBand_grade_point_check" CHECK ("gradePoint" IS NULL OR "gradePoint" >= 0);

ALTER TABLE "Shift"
  ADD CONSTRAINT "Shift_start_time_format_check" CHECK ("startTime" IS NULL OR "startTime" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "Shift_end_time_format_check" CHECK ("endTime" IS NULL OR "endTime" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "Shift_late_after_format_check" CHECK ("lateAfter" IS NULL OR "lateAfter" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "Shift_early_leave_format_check" CHECK ("earlyLeaveBefore" IS NULL OR "earlyLeaveBefore" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$');

ALTER TABLE "Period"
  ADD CONSTRAINT "Period_start_time_format_check" CHECK ("startTime" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "Period_end_time_format_check" CHECK ("endTime" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "Period_time_order_check" CHECK ("startTime" < "endTime");

ALTER TABLE "ExamSubject"
  ADD CONSTRAINT "ExamSubject_start_time_format_check" CHECK ("startTime" IS NULL OR "startTime" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "ExamSubject_end_time_format_check" CHECK ("endTime" IS NULL OR "endTime" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "ExamSubject_time_order_check" CHECK ("startTime" IS NULL OR "endTime" IS NULL OR "startTime" < "endTime");

ALTER TABLE "FeeStructure"
  ADD CONSTRAINT "FeeStructure_amount_check" CHECK ("amount" >= 0),
  ADD CONSTRAINT "FeeStructure_date_range_check" CHECK ("effectiveTo" IS NULL OR "effectiveFrom" IS NULL OR "effectiveFrom" <= "effectiveTo");

ALTER TABLE "StudentFeePolicy"
  ADD CONSTRAINT "StudentFeePolicy_value_check" CHECK ("concessionValue" IS NULL OR "concessionValue" >= 0),
  ADD CONSTRAINT "StudentFeePolicy_percentage_check" CHECK ("concessionType" <> 'PERCENTAGE' OR "concessionValue" <= 100),
  ADD CONSTRAINT "StudentFeePolicy_date_range_check" CHECK ("validTo" IS NULL OR "validFrom" IS NULL OR "validFrom" <= "validTo");

ALTER TABLE "FeeInvoice"
  ADD CONSTRAINT "FeeInvoice_amounts_check" CHECK (
    "subtotal" >= 0 AND "discountTotal" >= 0 AND "fineTotal" >= 0 AND
    "total" >= 0 AND "paidTotal" >= 0 AND "balance" >= 0 AND
    "total" = "subtotal" - "discountTotal" + "fineTotal" AND
    "balance" = "total" - "paidTotal"
  );

ALTER TABLE "FeeInvoiceItem"
  ADD CONSTRAINT "FeeInvoiceItem_amounts_check" CHECK (
    "quantity" > 0 AND "unitAmount" >= 0 AND "amount" >= 0 AND "discountAmount" >= 0
  );

ALTER TABLE "FeeInstallment"
  ADD CONSTRAINT "FeeInstallment_amounts_check" CHECK ("amount" > 0 AND "paidAmount" >= 0 AND "paidAmount" <= "amount");

ALTER TABLE "FeePayment"
  ADD CONSTRAINT "FeePayment_amount_check" CHECK ("amount" > 0);

ALTER TABLE "FeePaymentAllocation"
  ADD CONSTRAINT "FeePaymentAllocation_amount_check" CHECK ("amount" > 0);

ALTER TABLE "OpeningBalance"
  ADD CONSTRAINT "OpeningBalance_entry_check" CHECK (
    "debit" >= 0 AND "credit" >= 0 AND
    (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0) OR ("debit" = 0 AND "credit" = 0))
  );

ALTER TABLE "VoucherLine"
  ADD CONSTRAINT "VoucherLine_entry_check" CHECK (
    "debit" >= 0 AND "credit" >= 0 AND
    (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0))
  );

ALTER TABLE "Voucher"
  ADD CONSTRAINT "Voucher_totals_check" CHECK (
    "totalDebit" >= 0 AND "totalCredit" >= 0 AND
    ("status" NOT IN ('POSTED', 'REVERSED') OR ("totalDebit" = "totalCredit" AND "totalDebit" > 0))
  );

ALTER TABLE "PayrollRun"
  ADD CONSTRAINT "PayrollRun_period_check" CHECK ("periodMonth" BETWEEN 1 AND 12 AND "periodYear" >= 2000),
  ADD CONSTRAINT "PayrollRun_amounts_check" CHECK ("totalGross" >= 0 AND "totalDeduction" >= 0 AND "totalNet" >= 0);

ALTER TABLE "PayrollItem"
  ADD CONSTRAINT "PayrollItem_amounts_check" CHECK (
    "basicSalary" >= 0 AND "grossSalary" >= 0 AND "totalDeduction" >= 0 AND "netSalary" >= 0
  );

ALTER TABLE "SalaryPayment"
  ADD CONSTRAINT "SalaryPayment_amount_check" CHECK ("amount" > 0);

ALTER TABLE "DocumentRequest"
  ADD CONSTRAINT "DocumentRequest_copies_check" CHECK ("requestedCopies" > 0);

ALTER TABLE "StoredFile"
  ADD CONSTRAINT "StoredFile_size_check" CHECK ("sizeBytes" >= 0);

-- ---------------------------------------------------------------------------
-- Branch consistency
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "assert_branch_references"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  argument_index integer := 0;
  foreign_id_text text;
  referenced_branch uuid;
  allow_global boolean;
  reference_found boolean;
BEGIN
  IF (TG_NARGS % 3) <> 0 THEN
    RAISE EXCEPTION 'assert_branch_references expects table, column, allow-global triples';
  END IF;

  WHILE argument_index < TG_NARGS LOOP
    foreign_id_text := to_jsonb(NEW) ->> TG_ARGV[argument_index + 1];
    allow_global := TG_ARGV[argument_index + 2]::boolean;

    IF foreign_id_text IS NOT NULL THEN
      EXECUTE format(
        'SELECT "branchId", true FROM %I WHERE "id" = $1',
        TG_ARGV[argument_index]
      ) INTO referenced_branch, reference_found USING foreign_id_text::uuid;

      IF COALESCE(reference_found, false) THEN
        IF NOT (allow_global AND referenced_branch IS NULL)
           AND referenced_branch IS DISTINCT FROM NEW."branchId" THEN
          RAISE EXCEPTION USING
            ERRCODE = '23514',
            MESSAGE = format(
              'Branch mismatch on %s.%s: row branch %s does not match referenced %s branch %s',
              TG_TABLE_NAME,
              TG_ARGV[argument_index + 1],
              NEW."branchId",
              TG_ARGV[argument_index],
              referenced_branch
            );
        END IF;
      END IF;
    END IF;

    referenced_branch := NULL;
    reference_found := false;
    argument_index := argument_index + 3;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Section_branch_refs_check" BEFORE INSERT OR UPDATE ON "Section"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Class','classId','false','AcademicYear','academicYearId','false','Shift','shiftId','false','Employee','classTeacherId','false');
CREATE TRIGGER "Subject_branch_refs_check" BEFORE INSERT OR UPDATE ON "Subject"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Subject','masterSubjectId','false');
CREATE TRIGGER "TeacherAssignment_branch_refs_check" BEFORE INSERT OR UPDATE ON "TeacherAssignment"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('AcademicYear','academicYearId','false','Employee','employeeId','false','Section','sectionId','false','Subject','subjectId','false');
CREATE TRIGGER "Guardian_branch_refs_check" BEFORE INSERT OR UPDATE ON "Guardian"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('StoredFile','photoFileId','true');
CREATE TRIGGER "Student_branch_refs_check" BEFORE INSERT OR UPDATE ON "Student"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('StoredFile','photoFileId','true');
CREATE TRIGGER "Admission_branch_refs_check" BEFORE INSERT OR UPDATE ON "Admission"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Class','appliedClassId','false','AcademicYear','academicYearId','false','Student','studentId','false');
CREATE TRIGGER "Enrollment_branch_refs_check" BEFORE INSERT OR UPDATE ON "Enrollment"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false','AcademicYear','academicYearId','false','Class','classId','false','Section','sectionId','false','Enrollment','previousEnrollmentId','false');
CREATE TRIGGER "StudentLeave_branch_refs_check" BEFORE INSERT OR UPDATE ON "StudentLeave"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false');
CREATE TRIGGER "Employee_branch_refs_check" BEFORE INSERT OR UPDATE ON "Employee"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Department','departmentId','true','Designation','designationId','true','Shift','shiftId','false','StoredFile','photoFileId','true');
CREATE TRIGGER "StudentAttendance_branch_refs_check" BEFORE INSERT OR UPDATE ON "StudentAttendance"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false','Enrollment','enrollmentId','false');
CREATE TRIGGER "EmployeeAttendance_branch_refs_check" BEFORE INSERT OR UPDATE ON "EmployeeAttendance"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Employee','employeeId','false','Shift','shiftId','false');
CREATE TRIGGER "ClassRoutine_branch_refs_check" BEFORE INSERT OR UPDATE ON "ClassRoutine"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('AcademicYear','academicYearId','false','Class','classId','false','Section','sectionId','false','Subject','subjectId','false','Period','periodId','false','Employee','teacherEmployeeId','false','Employee','substituteForEmployeeId','false');
CREATE TRIGGER "Syllabus_branch_refs_check" BEFORE INSERT OR UPDATE ON "Syllabus"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('AcademicYear','academicYearId','false','Class','classId','false','Subject','subjectId','false','StoredFile','attachmentFileId','true');
CREATE TRIGGER "ClassNote_branch_refs_check" BEFORE INSERT OR UPDATE ON "ClassNote"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Class','classId','false','Section','sectionId','false','Subject','subjectId','false','StoredFile','attachmentFileId','true');
CREATE TRIGGER "Exam_branch_refs_check" BEFORE INSERT OR UPDATE ON "Exam"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('AcademicYear','academicYearId','false','Class','classId','false','ExamType','examTypeId','true');
CREATE TRIGGER "StudentMark_branch_refs_check" BEFORE INSERT OR UPDATE ON "StudentMark"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Exam','examId','false','Student','studentId','false','Subject','subjectId','false');
CREATE TRIGGER "MarkHistory_branch_refs_check" BEFORE INSERT OR UPDATE ON "MarkHistory"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('StudentMark','markId','false');
CREATE TRIGGER "GradingScale_branch_refs_check" BEFORE INSERT OR UPDATE ON "GradingScale"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Class','classId','false');
CREATE TRIGGER "StudentResult_branch_refs_check" BEFORE INSERT OR UPDATE ON "StudentResult"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Exam','examId','false','Student','studentId','false','GradingScale','gradingScaleId','true');
CREATE TRIGGER "AdmitCard_branch_refs_check" BEFORE INSERT OR UPDATE ON "AdmitCard"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Exam','examId','false','Student','studentId','false','StoredFile','fileId','true');
CREATE TRIGGER "SeatPlan_branch_refs_check" BEFORE INSERT OR UPDATE ON "SeatPlan"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Exam','examId','false');
CREATE TRIGGER "FeeStructure_branch_refs_check" BEFORE INSERT OR UPDATE ON "FeeStructure"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('FeeCategory','feeCategoryId','true','AcademicYear','academicYearId','false','Class','classId','false');
CREATE TRIGGER "StudentFeePolicy_branch_refs_check" BEFORE INSERT OR UPDATE ON "StudentFeePolicy"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false','FeeCategory','feeCategoryId','true');
CREATE TRIGGER "FeeInvoice_branch_refs_check" BEFORE INSERT OR UPDATE ON "FeeInvoice"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false','AcademicYear','academicYearId','false');
CREATE TRIGGER "FeeInstallment_branch_refs_check" BEFORE INSERT OR UPDATE ON "FeeInstallment"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('FeeInvoice','invoiceId','false');
CREATE TRIGGER "FeePayment_branch_refs_check" BEFORE INSERT OR UPDATE ON "FeePayment"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false');
CREATE TRIGGER "FeePaymentAllocation_branch_refs_check" BEFORE INSERT OR UPDATE ON "FeePaymentAllocation"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('FeePayment','paymentId','false','FeeInvoice','invoiceId','false','FeeInstallment','installmentId','false');
CREATE TRIGGER "Account_branch_refs_check" BEFORE INSERT OR UPDATE ON "Account"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Account','parentId','false');
CREATE TRIGGER "OpeningBalance_branch_refs_check" BEFORE INSERT OR UPDATE ON "OpeningBalance"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('FiscalYear','fiscalYearId','false','Account','accountId','false');
CREATE TRIGGER "BankAccount_branch_refs_check" BEFORE INSERT OR UPDATE ON "BankAccount"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Account','accountId','false');
CREATE TRIGGER "Voucher_branch_refs_check" BEFORE INSERT OR UPDATE ON "Voucher"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('FiscalYear','fiscalYearId','false','Voucher','reversalOfId','false');
CREATE TRIGGER "PayrollItem_branch_refs_check" BEFORE INSERT OR UPDATE ON "PayrollItem"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('PayrollRun','payrollRunId','false','Employee','employeeId','false','StoredFile','payslipFileId','true');
CREATE TRIGGER "SalaryPayment_branch_refs_check" BEFORE INSERT OR UPDATE ON "SalaryPayment"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('PayrollItem','payrollItemId','false','Voucher','voucherId','false');
CREATE TRIGGER "LeaveRequest_branch_refs_check" BEFORE INSERT OR UPDATE ON "LeaveRequest"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Employee','employeeId','false','LeaveType','leaveTypeId','true');
CREATE TRIGGER "DocumentRequest_branch_refs_check" BEFORE INSERT OR UPDATE ON "DocumentRequest"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false');
CREATE TRIGGER "DocumentIssue_branch_refs_check" BEFORE INSERT OR UPDATE ON "DocumentIssue"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('DocumentRequest','requestId','false','StoredFile','fileId','true','DocumentIssue','reissuedFromId','false');
CREATE TRIGGER "Notice_branch_refs_check" BEFORE INSERT OR UPDATE ON "Notice"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('StoredFile','attachmentFileId','true');
CREATE TRIGGER "MessageCampaign_branch_refs_check" BEFORE INSERT OR UPDATE ON "MessageCampaign"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('MessageTemplate','templateId','true');
CREATE TRIGGER "OutboundMessage_branch_refs_check" BEFORE INSERT OR UPDATE ON "OutboundMessage"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('MessageCampaign','campaignId','true','MessageTemplate','templateId','true');
CREATE TRIGGER "CmsArticle_branch_refs_check" BEFORE INSERT OR UPDATE ON "CmsArticle"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('StoredFile','featuredFileId','true');
CREATE TRIGGER "CmsBanner_branch_refs_check" BEFORE INSERT OR UPDATE ON "CmsBanner"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('StoredFile','imageFileId','true');

-- Branch-scoped roles must have a matching branch assignment. Deleting the
-- assignment is also blocked while such a role grant exists.
CREATE OR REPLACE FUNCTION "assert_user_role_branch_assignment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."branchId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "UserBranch"
    WHERE "userId" = NEW."userId" AND "branchId" = NEW."branchId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'A branch-scoped role requires a matching UserBranch assignment';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "UserRole_branch_assignment_check"
BEFORE INSERT OR UPDATE ON "UserRole"
FOR EACH ROW EXECUTE FUNCTION "assert_user_role_branch_assignment"();

CREATE OR REPLACE FUNCTION "protect_user_branch_assignment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "UserRole"
    WHERE "userId" = OLD."userId" AND "branchId" = OLD."branchId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'Cannot remove a UserBranch assignment while branch-scoped roles depend on it';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "UserBranch_role_dependency_check"
BEFORE DELETE OR UPDATE OF "userId", "branchId" ON "UserBranch"
FOR EACH ROW EXECUTE FUNCTION "protect_user_branch_assignment"();

-- ---------------------------------------------------------------------------
-- Specialized relational invariants for child tables without branchId
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "assert_voucher_line_branch"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "Voucher" v
    JOIN "Account" a ON a."id" = NEW."accountId"
    WHERE v."id" = NEW."voucherId" AND v."branchId" = a."branchId"
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Voucher line account must belong to the voucher branch';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "VoucherLine_branch_check" BEFORE INSERT OR UPDATE ON "VoucherLine"
FOR EACH ROW EXECUTE FUNCTION "assert_voucher_line_branch"();

CREATE OR REPLACE FUNCTION "assert_fee_allocation_consistency"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "FeePayment" p
    JOIN "FeeInvoice" i ON i."id" = NEW."invoiceId"
    WHERE p."id" = NEW."paymentId"
      AND p."branchId" = i."branchId"
      AND p."studentId" = i."studentId"
      AND (NEW."installmentId" IS NULL OR EXISTS (
        SELECT 1 FROM "FeeInstallment" fi
        WHERE fi."id" = NEW."installmentId" AND fi."invoiceId" = NEW."invoiceId"
      ))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Fee allocation payment, invoice, installment, and student must be consistent';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FeePaymentAllocation_consistency_check"
BEFORE INSERT OR UPDATE ON "FeePaymentAllocation"
FOR EACH ROW EXECUTE FUNCTION "assert_fee_allocation_consistency"();

-- ---------------------------------------------------------------------------
-- Append-only audit log
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "prevent_audit_log_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION USING
    ERRCODE = '55000',
    MESSAGE = 'AuditLog is append-only; UPDATE and DELETE are not allowed';
END;
$$;

CREATE TRIGGER "AuditLog_immutable"
BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION "prevent_audit_log_mutation"();
