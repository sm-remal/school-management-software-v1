"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { loadPrintHeader } from "@/features/organization/client/print-header";
import { listSections } from "@/features/sections/client/section-api";
import { printedOn, printPage } from "@/lib/client/print-window";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { registerHtml } from "../types/attendance-register.print";
import { type DayMark, formatPercentage, markStyles, monthlyReportCsv } from "../types/attendance-report.types";
import { getAttendanceAlerts, getMonthlyReport } from "./attendance-api";
import { StudentAttendancePanel } from "./student-attendance-panel";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const weekdayLetters = ["S", "M", "T", "W", "T", "F", "S"];

const messageOf = (error: unknown): string => (error instanceof ApiError ? error.message : "Please try again.");

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

const legend: readonly DayMark[] = ["PRESENT", "LATE", "ABSENT", "LEAVE", "APPROVED_LEAVE", "UNMARKED", "HOLIDAY"];

type View = "monthly" | "alerts";

const AttendanceReports = () => {
  const { accessToken, assignedBranches } = useAuth();
  const today = dhakaToday();
  const [view, setView] = useState<View>("monthly");
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [alertClassId, setAlertClassId] = useState("");
  const [minStreak, setMinStreak] = useState(3);
  const [belowPercent, setBelowPercent] = useState(75);
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;

  const yearsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const classesQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.classes.list(branchId ?? ""),
    queryFn: () => listClasses(branchId ?? "", accessToken ?? ""),
  });
  const years = (yearsQuery.data?.data ?? []).filter((year) => year.status === "ACTIVE");
  const classes = (classesQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const yearId = selectedYearId ?? years.find((year) => year.isCurrent)?.id ?? years[0]?.id ?? null;
  const classId = selectedClassId ?? classes[0]?.id ?? null;
  const sectionsQuery = useQuery({
    enabled: ready && yearId !== null && classId !== null,
    queryKey: queryKeys.sections.list(branchId ?? "", yearId ?? "", classId ?? ""),
    queryFn: () => listSections(branchId ?? "", yearId ?? "", classId ?? "", accessToken ?? ""),
  });
  const sections = (sectionsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const sectionId =
    selectedSectionId && sections.some((item) => item.id === selectedSectionId) ? selectedSectionId : (sections[0]?.id ?? null);

  const monthlyQuery = useQuery({
    enabled: ready && view === "monthly" && sectionId !== null && month !== "",
    queryKey: queryKeys.attendance.monthly(branchId ?? "", sectionId ?? "", month),
    queryFn: () => getMonthlyReport(branchId ?? "", sectionId ?? "", month, accessToken ?? ""),
    retry: false,
  });
  const alertFilters = { classId: alertClassId || undefined, minStreak, belowPercent };
  const alertsQuery = useQuery({
    enabled: ready && view === "alerts",
    queryKey: queryKeys.attendance.alerts(branchId ?? "", alertFilters),
    queryFn: () => getAttendanceAlerts(branchId ?? "", alertFilters, accessToken ?? ""),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const renderMonthly = (): ReactNode => {
    if (yearsQuery.isPending || classesQuery.isPending) return <LoadingState label="Loading classes" />;
    if (years.length === 0 || classes.length === 0) {
      return <EmptyState description="Create an active academic year and class first." title="Academic setup is incomplete" />;
    }
    if (sectionsQuery.isPending) return <LoadingState label="Loading sections" />;
    if (sections.length === 0) return <EmptyState description="This class has no active section in the selected year." title="No sections" />;
    if (monthlyQuery.isPending) return <LoadingState label="Building report" />;
    if (monthlyQuery.isError) return <ErrorState description={messageOf(monthlyQuery.error)} title="Report could not be built" />;
    const report = monthlyQuery.data.data;
    if (report.students.length === 0) return <EmptyState description="No students were enrolled in this section during the month." title="No students" />;
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="border border-border px-2 py-1">School days: {report.schoolDays}</span>
            <span className="border border-border px-2 py-1">Students: {report.students.length}</span>
            <span className="border border-green-300 bg-green-50 px-2 py-1 text-green-900">
              Section attendance: {formatPercentage(report.totals.percentage)}
            </span>
            <span className="border border-border px-2 py-1">Absences: {report.totals.absent}</span>
            {report.totals.unmarked > 0 ? (
              <span className="border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900">Not marked: {report.totals.unmarked}</span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setPrintError(null);
                const branchName = assignedBranches.find((branch) => branch.id === branchId)?.name ?? "";
                printPage("attendance register", async () =>
                  registerHtml(report, await loadPrintHeader(accessToken), branchName, printedOn()),
                ).catch((error: unknown) => setPrintError(messageOf(error)));
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              Print register
            </Button>
            <Button
              onClick={() =>
                saveBlob(
                  new Blob([monthlyReportCsv(report)], { type: "text/csv;charset=utf-8" }),
                  `attendance-${report.section.className}-${report.section.name}-${report.month}.csv`.replace(/\s+/g, "_"),
                )
              }
              size="sm"
              type="button"
              variant="outline"
            >
              Download CSV (Excel)
            </Button>
          </div>
        </div>
        {printError ? <ErrorState description={printError} title="The register could not be printed" /> : null}
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          {legend.map((mark) => (
            <span key={mark}>
              <span className={`inline-block min-w-6 border border-border px-1 text-center ${markStyles[mark].className}`}>
                {markStyles[mark].code || " "}
              </span>{" "}
              {markStyles[mark].label}
            </span>
          ))}
        </div>
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full border-collapse text-center text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="sticky left-0 z-10 bg-muted px-2 py-2 text-left">Roll</th>
                <th className="sticky left-10 z-10 bg-muted px-2 py-2 text-left">Student</th>
                {report.days.map((day) => (
                  <th
                    className={`min-w-7 px-0.5 py-1 font-normal ${day.isSchoolDay ? "" : "bg-muted"}`}
                    key={day.date}
                    title={day.holiday ?? day.date}
                  >
                    <span className="block font-medium">{Number(day.date.slice(8))}</span>
                    <span className="block">{weekdayLetters[day.weekday]}</span>
                  </th>
                ))}
                <th className="px-2 py-2">P</th>
                <th className="px-2 py-2">L</th>
                <th className="px-2 py-2">A</th>
                <th className="px-2 py-2">Lv</th>
                <th className="px-2 py-2">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {report.students.map((student) => (
                <tr key={student.studentId}>
                  <td className="sticky left-0 bg-card px-2 py-1 text-left">{student.rollNumber ?? "—"}</td>
                  <td className="sticky left-10 bg-card px-2 py-1 text-left whitespace-nowrap">
                    <button
                      className="text-left font-medium text-primary underline-offset-2 hover:underline"
                      onClick={() => setOpenStudentId(student.studentId)}
                      title="Show this student's year"
                      type="button"
                    >
                      {student.fullName}
                    </button>
                    {student.currentAbsentStreak >= 3 ? (
                      <span className="ml-1 text-red-700" title={`Absent ${student.currentAbsentStreak} school days in a row`}>
                        ⚠
                      </span>
                    ) : null}
                  </td>
                  {student.marks.map((mark, index) => (
                    <td
                      className={`px-0.5 py-1 ${markStyles[mark].className}`}
                      key={report.days[index]?.date ?? index}
                      title={`${report.days[index]?.date}: ${markStyles[mark].label}`}
                    >
                      {markStyles[mark].code}
                    </td>
                  ))}
                  <td className="px-2 py-1">{student.present}</td>
                  <td className="px-2 py-1">{student.late}</td>
                  <td className="px-2 py-1">{student.absent}</td>
                  <td className="px-2 py-1">{student.leave}</td>
                  <td className={`px-2 py-1 font-semibold ${student.percentage !== null && student.percentage < 75 ? "text-red-700" : ""}`}>
                    {formatPercentage(student.percentage)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Attendance % = (Present + Late) ÷ (Present + Late + Absent). Leave and days not yet marked are not counted
          against the student. Click a name to see the whole year.
        </p>
      </div>
    );
  };

  const renderAlerts = (): ReactNode => {
    if (alertsQuery.isPending) return <LoadingState label="Checking attendance" />;
    if (alertsQuery.isError) return <ErrorState description={messageOf(alertsQuery.error)} title="Alerts could not be loaded" />;
    const result = alertsQuery.data.data;
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Last 30 days ({result.from} to {result.to}): students absent {result.minStreak}+ school days in a row (still
          absent), or below {result.belowPercent}% attendance with at least 5 marked days.
        </p>
        {result.students.length === 0 ? (
          <EmptyState description="No student needs attention for these settings." title="All clear" />
        ) : (
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-3">Student</th>
                  <th className="px-3 py-3">Class</th>
                  <th className="px-3 py-3">Why</th>
                  <th className="px-3 py-3 text-right">Absent in a row</th>
                  <th className="px-3 py-3 text-right">Attendance</th>
                  <th className="px-3 py-3 text-right">P / L / A / Lv</th>
                  <th className="px-3 py-3">Phone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {result.students.map((student) => (
                  <tr key={student.studentId}>
                    <td className="px-3 py-2">
                      <button
                        className="text-left font-medium text-primary underline-offset-2 hover:underline"
                        onClick={() => setOpenStudentId(student.studentId)}
                        type="button"
                      >
                        {student.fullName}
                      </button>
                      <span className="block text-xs text-muted-foreground">{student.studentNumber}</span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {student.className}
                      {student.sectionName ? `, ${student.sectionName}` : ""}
                      {student.rollNumber ? ` · Roll ${student.rollNumber}` : ""}
                    </td>
                    <td className="space-x-1 px-3 py-2">
                      {student.reasons.map((reason) => (
                        <span
                          className={`border px-1.5 py-0.5 text-xs ${
                            reason === "ABSENT_STREAK" ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"
                          }`}
                          key={reason}
                        >
                          {reason === "ABSENT_STREAK" ? "Absent in a row" : "Low attendance"}
                        </span>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-right">{student.currentAbsentStreak}</td>
                    <td className="px-3 py-2 text-right">{formatPercentage(student.percentage)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {student.present} / {student.late} / {student.absent} / {student.leave}
                    </td>
                    <td className="px-3 py-2">{student.phone ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Monthly attendance register for a section, and students who need attention."
        title="Attendance reports"
      />
      <div className="flex gap-2" role="tablist">
        {(["monthly", "alerts"] as const).map((option) => (
          <Button
            aria-selected={view === option}
            key={option}
            onClick={() => setView(option)}
            role="tab"
            type="button"
            variant={view === option ? "default" : "outline"}
          >
            {option === "monthly" ? "Monthly register" : "Absence alerts"}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Field id="report-branch" label="Branch">
          <select
            className={selectClassName}
            id="report-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setSelectedClassId(null);
              setSelectedSectionId(null);
              setAlertClassId("");
              setOpenStudentId(null);
            }}
            value={branchId ?? ""}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        {view === "monthly" ? (
          <>
            <Field id="report-month" label="Month">
              <Input className="h-10" id="report-month" max={today.slice(0, 7)} onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
            </Field>
            <Field id="report-year" label="Academic year">
              <select
                className={selectClassName}
                id="report-year"
                onChange={(event) => {
                  setSelectedYearId(event.target.value);
                  setSelectedSectionId(null);
                }}
                value={yearId ?? ""}
              >
                {years.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.isCurrent ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="report-class" label="Class">
              <select
                className={selectClassName}
                id="report-class"
                onChange={(event) => {
                  setSelectedClassId(event.target.value);
                  setSelectedSectionId(null);
                }}
                value={classId ?? ""}
              >
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="report-section" label="Section">
              <select
                className={selectClassName}
                id="report-section"
                onChange={(event) => setSelectedSectionId(event.target.value)}
                value={sectionId ?? ""}
              >
                {sections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : (
          <>
            <Field id="alert-class" label="Class">
              <select className={selectClassName} id="alert-class" onChange={(event) => setAlertClassId(event.target.value)} value={alertClassId}>
                <option value="">All classes</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="alert-streak" label="Absent in a row (days)">
              <select className={selectClassName} id="alert-streak" onChange={(event) => setMinStreak(Number(event.target.value))} value={minStreak}>
                {[2, 3, 4, 5, 7, 10].map((value) => (
                  <option key={value} value={value}>
                    {value}+
                  </option>
                ))}
              </select>
            </Field>
            <Field id="alert-percent" label="Attendance below">
              <select className={selectClassName} id="alert-percent" onChange={(event) => setBelowPercent(Number(event.target.value))} value={belowPercent}>
                {[60, 70, 75, 80, 90].map((value) => (
                  <option key={value} value={value}>
                    {value}%
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>

      {openStudentId && branchId ? (
        <StudentAttendancePanel
          accessToken={accessToken}
          branchId={branchId}
          key={openStudentId}
          onClose={() => setOpenStudentId(null)}
          studentId={openStudentId}
        />
      ) : null}

      {view === "monthly" ? renderMonthly() : renderAlerts()}
    </section>
  );
};

export { AttendanceReports };
