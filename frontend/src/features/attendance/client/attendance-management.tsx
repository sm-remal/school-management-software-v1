"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { listSections } from "@/features/sections/client/section-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { getAttendanceSheet } from "./attendance-api";
import { AttendanceSheetEditor } from "./attendance-sheet";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Attendance could not be loaded. Please try again.";

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

const AttendanceManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const today = dhakaToday();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const canCreate = permissionCodes.includes("attendance.create");
  const canUpdate = permissionCodes.includes("attendance.update");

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
    selectedSectionId && sections.some((item) => item.id === selectedSectionId)
      ? selectedSectionId
      : (sections[0]?.id ?? null);

  const sheetKey = queryKeys.attendance.sheet(branchId ?? "", sectionId ?? "", date);
  const sheetQuery = useQuery({
    enabled: ready && sectionId !== null && date !== "",
    queryKey: sheetKey,
    queryFn: () => getAttendanceSheet(branchId ?? "", sectionId ?? "", date, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const renderSheet = (): ReactNode => {
    if (yearsQuery.isPending || classesQuery.isPending) return <LoadingState label="Loading classes" />;
    if (years.length === 0 || classes.length === 0) {
      return <EmptyState description="Create an active academic year and class first." title="Academic setup is incomplete" />;
    }
    if (sectionsQuery.isPending) return <LoadingState label="Loading sections" />;
    if (sections.length === 0) {
      return <EmptyState description="This class has no active section in the selected year." title="No sections" />;
    }
    if (sheetQuery.isPending) return <LoadingState label="Loading students" />;
    if (sheetQuery.isError) return <ErrorState description={messageOf(sheetQuery.error)} title="Attendance could not be loaded" />;
    const sheet = sheetQuery.data.data;
    if (sheet.students.length === 0) {
      return (
        <EmptyState
          description="No students are enrolled in this section on this date. Assign sections on the Students page."
          title="No students"
        />
      );
    }
    return (
      <AttendanceSheetEditor
        accessToken={accessToken}
        branchId={branchId ?? ""}
        canCreate={canCreate}
        canUpdate={canUpdate}
        key={`${sheet.section.id}-${sheet.date}-${sheetQuery.dataUpdatedAt}`}
        onSaved={(saved) => queryClient.setQueryData(sheetKey, { success: true, message: "", data: saved })}
        requireCsrf={requireCsrf}
        sheet={sheet}
      />
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Take daily attendance for a section. Everyone starts as Present; mark only the exceptions."
        title="Attendance"
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Field id="attendance-branch" label="Branch">
          <select
            className={selectClassName}
            id="attendance-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setSelectedClassId(null);
              setSelectedSectionId(null);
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
        <Field id="attendance-date" label="Date">
          <Input
            className="h-10"
            id="attendance-date"
            max={today}
            onChange={(event) => setDate(event.target.value)}
            type="date"
            value={date}
          />
        </Field>
        <Field id="attendance-year" label="Academic year">
          <select
            className={selectClassName}
            id="attendance-year"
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
        <Field id="attendance-class" label="Class">
          <select
            className={selectClassName}
            id="attendance-class"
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
        <Field id="attendance-section" label="Section">
          <select
            className={selectClassName}
            id="attendance-section"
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
      </div>
      {renderSheet()}
    </section>
  );
};

export { AttendanceManagement };
