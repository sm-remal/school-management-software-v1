import type { Tabulation } from "../results/result.interface";
import type { AnnualSheet } from "../annual-results/annual-result.interface";
import { prisma } from "../../lib/prisma";
import { logger, serializeError } from "../../shared/logger";
import type { QueueRequest, SmsHooks } from "./sms.interface";
import { smsService } from "./sms.service";

// SMS step 12b: the automatic messages, made from what happened. See
// docs/SMS.md#when-messages-are-made. Every hook returns at once; the
// messages are made in the background, and a failure is only logged, so the
// action that triggered it never fails because of SMS.

const ABSENCE_DELAY_MS = 30 * 60 * 1000;
const isoDay = (value: Date): string => value.toISOString().slice(0, 10);

// Callers ignore the returned promise; tests may await it. It never rejects.
const inBackground = (what: string, task: () => Promise<unknown>): Promise<void> =>
  task().then(
    () => undefined,
    (error: unknown) => {
      logger.error(
        { event: "sms.notify.failed", what, error: serializeError(error) },
        "Automatic SMS not made",
      );
    },
  );

// The organization's and the branch's names for {schoolName} and {branchName}.
const names = async (branchId: string | null) => {
  const [organization, branch] = await Promise.all([
    prisma.organization.findFirst({ select: { name: true } }),
    branchId ? prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } }) : null,
  ]);
  return { schoolName: organization?.name ?? "", branchName: branch?.name ?? "" };
};

type GuardianTarget = Readonly<{
  studentId: string;
  studentName: string;
  className: string;
  sectionName: string;
  roll: string;
  guardianId: string | null;
  phone: string | null;
}>;

// Each student's main guardian (or, without one marked main, the first with
// a phone) and the student's current class, section and roll.
const guardianTargets = async (studentIds: readonly string[]): Promise<GuardianTarget[]> => {
  if (studentIds.length === 0) return [];
  const students = await prisma.student.findMany({
    where: { id: { in: [...studentIds] } },
    select: {
      id: true,
      fullName: true,
      guardians: {
        select: { isPrimary: true, guardian: { select: { id: true, phone: true } } },
      },
      enrollments: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          rollNumber: true,
          class: { select: { name: true } },
          section: { select: { name: true } },
        },
      },
    },
  });
  return students.map((student) => {
    const main =
      student.guardians.find((link) => link.isPrimary) ??
      student.guardians.find((link) => link.guardian.phone) ??
      null;
    const enrollment = student.enrollments[0];
    return {
      studentId: student.id,
      studentName: student.fullName,
      className: enrollment?.class.name ?? "",
      sectionName: enrollment?.section?.name ?? "",
      roll: enrollment?.rollNumber ?? "",
      guardianId: main?.guardian.id ?? null,
      phone: main?.guardian.phone ?? null,
    };
  });
};

const guardianRequest = (
  branchId: string,
  target: GuardianTarget,
  values: QueueRequest["values"],
  related: Readonly<{ entity: string; id: string }>,
  actorId: string | null,
): QueueRequest => ({
  branchId,
  recipientType: "GUARDIAN",
  recipientId: target.guardianId,
  phone: target.phone,
  values: {
    studentName: target.studentName,
    className: target.className,
    sectionName: target.sectionName,
    roll: target.roll,
    ...values,
  },
  relatedEntity: related.entity,
  relatedEntityId: related.id,
  createdById: actorId,
});

// ------------------------------------------------------------------ events

// Absences today, sent 30 minutes later. A student set back to present
// before then has the waiting message cancelled. One message a day each: a
// student who already has a message for the day (not cancelled) gets none.
const absences: SmsHooks["absences"] = (input) =>
  inBackground("absences", async () => {
    const day = isoDay(input.date);
    const related = (studentId: string) => `${studentId}:${day}`;
    if (input.clearedStudentIds.length > 0) {
      await smsService.cancelRelated(
        "ABSENCE",
        "StudentAttendance",
        input.clearedStudentIds.map(related),
      );
    }
    if (input.absentStudentIds.length === 0) return;
    const already = await prisma.outboundMessage.findMany({
      where: {
        event: "ABSENCE",
        relatedEntity: "StudentAttendance",
        relatedEntityId: { in: input.absentStudentIds.map(related) },
        status: { not: "CANCELLED" },
      },
      select: { relatedEntityId: true },
    });
    const done = new Set(already.map((row) => row.relatedEntityId));
    const due = input.absentStudentIds.filter((studentId) => !done.has(related(studentId)));
    if (due.length === 0) return;
    const [common, targets] = await Promise.all([names(input.branchId), guardianTargets(due)]);
    await smsService.queueMany(
      "ABSENCE",
      targets.map((target) =>
        guardianRequest(
          input.branchId,
          target,
          { ...common, date: day },
          { entity: "StudentAttendance", id: related(target.studentId) },
          input.actorId,
        ),
      ),
      ABSENCE_DELAY_MS,
    );
  });

const feeReceipt: SmsHooks["feeReceipt"] = (paymentId, actorId) =>
  inBackground("feeReceipt", async () => {
    const payment = await prisma.feePayment.findUnique({
      where: { id: paymentId },
      select: {
        branchId: true,
        studentId: true,
        receiptNo: true,
        amount: true,
        paidAt: true,
        status: true,
      },
    });
    if (payment?.status !== "COMPLETED") return;
    const [common, [target]] = await Promise.all([
      names(payment.branchId),
      guardianTargets([payment.studentId]),
    ]);
    if (!target) return;
    await smsService.queueMany("FEE_RECEIPT", [
      guardianRequest(
        payment.branchId,
        target,
        {
          ...common,
          amount: Number(payment.amount.toString()),
          receiptNo: payment.receiptNo,
          date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(payment.paidAt),
        },
        { entity: "FeePayment", id: paymentId },
        actorId,
      ),
    ]);
  });

// Published results of an exam, except students whose result is held back
// for unpaid fees (and not waived).
const examResult: SmsHooks["examResult"] = (examId, actorId) =>
  inBackground("examResult", async () => {
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, branchId: true, name: true },
    });
    if (!exam) return;
    const results = await prisma.studentResult.findMany({
      where: { examId, status: "PUBLISHED" },
      select: { studentId: true, gpa: true, grade: true },
    });
    if (results.length === 0) return;
    // Loaded here: results and exam dues load this module themselves.
    const { examDueService } = await import("../exam-dues/exam-due.service");
    const held = await examDueService.withTabulationDues(exam.branchId, {
      exam: { id: exam.id },
      rows: results.map((row) => ({ studentId: row.studentId })),
    } as unknown as Tabulation);
    const withheld = new Set(
      held.rows.filter((row) => row.dues?.withheld).map((row) => row.studentId),
    );
    const shown = results.filter((row) => !withheld.has(row.studentId));
    const byStudent = new Map(shown.map((row) => [row.studentId, row]));
    const [common, targets] = await Promise.all([
      names(exam.branchId),
      guardianTargets([...byStudent.keys()]),
    ]);
    await smsService.queueMany(
      "RESULT_PUBLISHED",
      targets.map((target) => {
        const result = byStudent.get(target.studentId);
        return guardianRequest(
          exam.branchId,
          target,
          {
            ...common,
            examName: exam.name,
            gpa: result?.gpa ? Number(result.gpa.toString()).toFixed(2) : "",
            grade: result?.grade ?? "",
          },
          { entity: "Exam", id: `${exam.id}:${target.studentId}` },
          actorId,
        );
      }),
    );
  });

const annualResult: SmsHooks["annualResult"] = (branchId, academicYearId, classId, actorId) =>
  inBackground("annualResult", async () => {
    const [results, year] = await Promise.all([
      prisma.annualResult.findMany({
        where: { academicYearId, classId, status: "PUBLISHED" },
        select: { studentId: true, gpa: true, grade: true },
      }),
      prisma.academicYear.findUnique({ where: { id: academicYearId }, select: { name: true } }),
    ]);
    if (results.length === 0) return;
    const { examDueService } = await import("../exam-dues/exam-due.service");
    const held = await examDueService.withAnnualDues(branchId, {
      academicYear: { id: academicYearId },
      class: { id: classId },
      rows: results.map((row) => ({ studentId: row.studentId })),
    } as unknown as AnnualSheet);
    const withheld = new Set(
      held.rows.filter((row) => row.dues?.withheld).map((row) => row.studentId),
    );
    const byStudent = new Map(
      results.filter((row) => !withheld.has(row.studentId)).map((row) => [row.studentId, row]),
    );
    const [common, targets] = await Promise.all([
      names(branchId),
      guardianTargets([...byStudent.keys()]),
    ]);
    await smsService.queueMany(
      "RESULT_PUBLISHED",
      targets.map((target) => {
        const result = byStudent.get(target.studentId);
        return guardianRequest(
          branchId,
          target,
          {
            ...common,
            examName: `the annual result ${year?.name ?? ""}`.trim(),
            gpa: result ? Number(result.gpa.toString()).toFixed(2) : "",
            grade: result?.grade ?? "",
          },
          { entity: "AnnualResult", id: `${academicYearId}:${classId}:${target.studentId}` },
          actorId,
        );
      }),
    );
  });

const leaveDecision: SmsHooks["leaveDecision"] = (requestId, actorId) =>
  inBackground("leaveDecision", async () => {
    const request = await prisma.leaveRequest.findUnique({
      where: { id: requestId },
      select: {
        branchId: true,
        status: true,
        fromDate: true,
        toDate: true,
        leaveType: { select: { name: true } },
        employee: { select: { id: true, fullName: true, phone: true } },
      },
    });
    if (!request || (request.status !== "APPROVED" && request.status !== "REJECTED")) return;
    const common = await names(request.branchId);
    await smsService.queueMany("LEAVE_DECISION", [
      {
        branchId: request.branchId,
        recipientType: "EMPLOYEE",
        recipientId: request.employee.id,
        phone: request.employee.phone,
        values: {
          ...common,
          employeeName: request.employee.fullName,
          // "Casual leave", whether or not the type's name already says "leave".
          leaveType: /\bleave$/i.test(request.leaveType.name.trim())
            ? request.leaveType.name.trim()
            : `${request.leaveType.name.trim()} leave`,
          fromDate: isoDay(request.fromDate),
          toDate: isoDay(request.toDate),
          decision: request.status === "APPROVED" ? "approved" : "rejected",
        },
        relatedEntity: "LeaveRequest",
        relatedEntityId: requestId,
        createdById: actorId,
      },
    ]);
  });

// A published notice to its audience: parents get it through each active
// student's main guardian (one message per number), teachers and staff
// directly. The student audience has no numbers of its own.
const notice: SmsHooks["notice"] = (noticeId, actorId) =>
  inBackground("notice", async () => {
    const row = await prisma.notice.findUnique({
      where: { id: noticeId },
      select: { id: true, branchId: true, title: true, audiences: true, status: true },
    });
    if (row?.status !== "PUBLISHED") return;
    const branchFilter = row.branchId ? { branchId: row.branchId } : {};
    const requests: QueueRequest[] = [];
    const seen = new Set<string>();
    const common = await names(row.branchId);
    const add = (request: QueueRequest) => {
      const key = (request.phone ?? "").replace(/\D/g, "").slice(-10);
      if (key && seen.has(key)) return;
      if (key) seen.add(key);
      requests.push(request);
    };
    if (row.audiences.length === 0 || row.audiences.includes("PARENTS")) {
      const students = await prisma.student.findMany({
        where: { ...branchFilter, status: "ACTIVE" },
        select: { id: true, branchId: true },
      });
      const targets = await guardianTargets(students.map((student) => student.id));
      const branchOf = new Map(students.map((student) => [student.id, student.branchId]));
      for (const target of targets) {
        add(
          guardianRequest(
            branchOf.get(target.studentId) ?? row.branchId ?? "",
            target,
            { ...common, noticeTitle: row.title },
            { entity: "Notice", id: row.id },
            actorId,
          ),
        );
      }
    }
    const types = [
      ...(row.audiences.includes("TEACHERS") ? ["TEACHER" as const] : []),
      ...(row.audiences.includes("STAFF") ? ["STAFF" as const] : []),
    ];
    if (types.length > 0) {
      const employees = await prisma.employee.findMany({
        where: {
          ...branchFilter,
          status: "ACTIVE",
          ...(types.length === 1 && types[0] === "TEACHER"
            ? { employeeType: "TEACHER" }
            : types.length === 1
              ? { employeeType: { not: "TEACHER" } }
              : {}),
        },
        select: { id: true, branchId: true, phone: true },
      });
      for (const employee of employees) {
        add({
          branchId: employee.branchId,
          recipientType: "EMPLOYEE",
          recipientId: employee.id,
          phone: employee.phone,
          values: { ...common, noticeTitle: row.title },
          relatedEntity: "Notice",
          relatedEntityId: row.id,
          createdById: actorId,
        });
      }
    }
    await smsService.queueMany("NOTICE", requests);
  });

const substitute: SmsHooks["substitute"] = (routineId, actorId) =>
  inBackground("substitute", async () => {
    const routine = await prisma.classRoutine.findUnique({
      where: { id: routineId },
      select: {
        branchId: true,
        substituteDate: true,
        period: { select: { periodNo: true, startTime: true } },
        subject: { select: { name: true } },
        section: { select: { name: true, class: { select: { name: true } } } },
        teacher: { select: { id: true, fullName: true, phone: true } },
      },
    });
    if (!routine?.teacher || !routine.substituteDate) return;
    const common = await names(routine.branchId);
    await smsService.queueMany("SUBSTITUTE", [
      {
        branchId: routine.branchId,
        recipientType: "EMPLOYEE",
        recipientId: routine.teacher.id,
        phone: routine.teacher.phone,
        values: {
          ...common,
          teacherName: routine.teacher.fullName,
          date: isoDay(routine.substituteDate),
          period: `${routine.period.periodNo} (${routine.period.startTime})`,
          className: `${routine.section.class.name} ${routine.section.name}`,
          subject: routine.subject.name,
        },
        relatedEntity: "ClassRoutine",
        relatedEntityId: routineId,
        createdById: actorId,
      },
    ]);
  });

const smsHooks: SmsHooks = {
  absences,
  annualResult,
  examResult,
  feeReceipt,
  leaveDecision,
  notice,
  substitute,
};

// For services under test with injected repositories: nothing is sent.
const noSmsHooks: SmsHooks = {
  absences: () => undefined,
  annualResult: () => undefined,
  examResult: () => undefined,
  feeReceipt: () => undefined,
  leaveDecision: () => undefined,
  notice: () => undefined,
  substitute: () => undefined,
};

export { guardianTargets, names, noSmsHooks, smsHooks };
