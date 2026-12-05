import { Router } from "express";
import { openApiDocument } from "../docs/openapi";
import academicContentRouter from "../modules/academic-content/academic-content.routes";
import academicYearRouter from "../modules/academic-setup/academic-year.routes";
import accountingRouter from "../modules/accounting/accounting.routes";
import accountingReportRouter from "../modules/accounting-reports/accounting-report.routes";
import admissionRouter from "../modules/admissions/admission.routes";
import annualResultRouter from "../modules/annual-results/annual-result.routes";
import attendanceRouter from "../modules/attendance/attendance.routes";
import auditLogRouter from "../modules/audit-logs/audit-log.routes";
import authRouter from "../modules/auth/auth.routes";
import branchRouter from "../modules/branches/branch.routes";
import certificateRouter from "../modules/certificates/certificate.routes";
import classRoutineRouter from "../modules/class-routines/class-routine.routes";
import classSubjectRouter from "../modules/class-subjects/class-subject.routes";
import classRouter from "../modules/classes/class.routes";
import conductRouter from "../modules/conduct/conduct.routes";
import dashboardRouter from "../modules/dashboard/dashboard.routes";
import departmentRouter from "../modules/departments/department.routes";
import designationRouter from "../modules/designations/designation.routes";
import employeeRouter from "../modules/employees/employee.routes";
import examRouter from "../modules/exams/exam.routes";
import feeDiscountRouter from "../modules/fee-discounts/fee-discount.routes";
import feeInvoiceRouter from "../modules/fee-invoices/fee-invoice.routes";
import feePaymentRouter from "../modules/fee-payments/fee-payment.routes";
import feeReportRouter from "../modules/fee-reports/fee-report.routes";
import examDueRouter from "../modules/exam-dues/exam-due.routes";
import promotionRouter from "../modules/promotions/promotion.routes";
import feeRouter from "../modules/fees/fee.routes";
import groupStreamRouter from "../modules/group-streams/group-stream.routes";
import holidayRouter from "../modules/holidays/holiday.routes";
import idCardRouter from "../modules/id-cards/id-card.routes";
import leaveRouter from "../modules/leave/leave.routes";
import marksRouter from "../modules/marks/marks.routes";
import meRouter from "../modules/me/me.routes";
import mediumRouter from "../modules/mediums/medium.routes";
import noticeRouter from "../modules/notices/notice.routes";
import organizationRouter from "../modules/organization/organization.routes";
import payrollReportRouter from "../modules/payroll-reports/payroll-report.routes";
import payrollRunRouter from "../modules/payroll-runs/payroll-run.routes";
import periodRouter from "../modules/periods/period.routes";
import reportCardRouter from "../modules/report-cards/report-card.routes";
import resultRouter from "../modules/results/result.routes";
import roleRouter from "../modules/roles/role.routes";
import salaryAdvanceRouter from "../modules/salary-advances/salary-advance.routes";
import salaryAssignmentRouter from "../modules/salary-assignments/salary-assignment.routes";
import salaryPaymentRouter from "../modules/salary-payments/salary-payment.routes";
import salarySetupRouter from "../modules/salary-setup/salary-setup.routes";
import sectionRouter from "../modules/sections/section.routes";
import shiftRouter from "../modules/shifts/shift.routes";
import smsRouter from "../modules/sms/sms.routes";
import staffAttendanceRouter from "../modules/staff-attendance/staff-attendance.routes";
import studentLeaveRouter from "../modules/student-leave/student-leave.routes";
import studentSubjectRouter from "../modules/student-subjects/student-subject.routes";
import studentRouter from "../modules/students/student.routes";
import subjectRouter from "../modules/subjects/subject.routes";
import teacherAssignmentRouter from "../modules/teacher-assignments/teacher-assignment.routes";
import transferRouter from "../modules/transfers/transfer.routes";
import userRouter from "../modules/users/user.routes";
import verificationRouter from "../modules/verification/verification.routes";
import voucherRouter from "../modules/vouchers/voucher.routes";
import { responseMessages } from "../utility/responseMessages";
import { sendResponse } from "../utility/sendResponse";

const apiVersion = "v1";
const documentationIndexPath = "/api/v1/docs";
const openApiDocumentPath = "/api/v1/docs/openapi.json";

const v1Router = Router();

v1Router.use("/auth", authRouter);
v1Router.use("/branches", branchRouter);
v1Router.use("/academic-years", academicYearRouter);
v1Router.use("/classes", classRouter);
v1Router.use("/class-subjects", classSubjectRouter);
v1Router.use("/sections", sectionRouter);
v1Router.use("/subjects", subjectRouter);
v1Router.use("/shifts", shiftRouter);
v1Router.use("/group-streams", groupStreamRouter);
v1Router.use("/mediums", mediumRouter);
v1Router.use("/departments", departmentRouter);
v1Router.use("/designations", designationRouter);
v1Router.use("/employees", employeeRouter);
v1Router.use("/teacher-assignments", teacherAssignmentRouter);
v1Router.use("/periods", periodRouter);
v1Router.use("/class-routines", classRoutineRouter);
v1Router.use("/admissions", admissionRouter);
v1Router.use("/students", studentRouter);
v1Router.use("/users", userRouter);
v1Router.use("/roles", roleRouter);
v1Router.use("/holidays", holidayRouter);
v1Router.use("/attendance", attendanceRouter);
v1Router.use("/staff-attendance", staffAttendanceRouter);
v1Router.use("/leave", leaveRouter);
v1Router.use("/student-leave", studentLeaveRouter);
v1Router.use("/academic-content", academicContentRouter);
v1Router.use("/dashboard", dashboardRouter);
v1Router.use("/notices", noticeRouter);
v1Router.use("/exams", examRouter);
v1Router.use("/marks", marksRouter);
v1Router.use("/conduct", conductRouter);
v1Router.use("/student-subjects", studentSubjectRouter);
v1Router.use("/results", resultRouter);
v1Router.use("/annual-results", annualResultRouter);
v1Router.use("/report-cards", reportCardRouter);
v1Router.use("/fees", feeRouter);
v1Router.use("/fee-discounts", feeDiscountRouter);
v1Router.use("/fee-invoices", feeInvoiceRouter);
v1Router.use("/fee-payments", feePaymentRouter);
v1Router.use("/fee-reports", feeReportRouter);
v1Router.use("/exam-dues", examDueRouter);
v1Router.use("/promotions", promotionRouter);
v1Router.use("/transfers", transferRouter);
v1Router.use("/certificates", certificateRouter);
v1Router.use("/id-cards", idCardRouter);
v1Router.use("/verify", verificationRouter);
v1Router.use("/audit-logs", auditLogRouter);
v1Router.use("/me", meRouter);
v1Router.use("/salary-setup", salarySetupRouter);
v1Router.use("/salary-assignments", salaryAssignmentRouter);
v1Router.use("/salary-advances", salaryAdvanceRouter);
v1Router.use("/payroll-runs", payrollRunRouter);
v1Router.use("/salary-payments", salaryPaymentRouter);
v1Router.use("/payroll-reports", payrollReportRouter);
v1Router.use("/accounting", accountingRouter);
v1Router.use("/vouchers", voucherRouter);
v1Router.use("/accounting-reports", accountingReportRouter);
v1Router.use("/sms", smsRouter);
v1Router.use("/organization", organizationRouter);

v1Router.get("/", (_request, response) => {
  sendResponse(response, {
    statusCode: 200,
    message: responseMessages.apiAvailable,
    data: {
      version: apiVersion,
      status: "available",
      documentation: {
        index: documentationIndexPath,
        openapi: openApiDocumentPath,
      },
    },
  });
});

v1Router.get("/docs", (_request, response) => {
  sendResponse(response, {
    statusCode: 200,
    message: responseMessages.apiDocumentationAvailable,
    data: {
      apiVersion,
      format: "OpenAPI 3.1",
      openapi: openApiDocumentPath,
      interactiveUi: "deferred",
    },
  });
});

v1Router.get("/docs/openapi.json", (_request, response) => {
  response.status(200).json(openApiDocument);
});

export { apiVersion, openApiDocumentPath };
export default v1Router;
