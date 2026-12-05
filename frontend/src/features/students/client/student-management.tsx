"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import {
  type ResidentialStatus,
  relationLabels,
  residentialLabels,
} from "@/features/admissions/types/admission.types";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { listSections } from "@/features/sections/client/section-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type StudentListParams,
  type StudentStatus,
  studentStatusLabels,
} from "../types/student.types";
import { listStudents } from "./student-api";
import { StudentProfile } from "./student-profile";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

type ListMeta = Readonly<{ page: number; pageSize: number; total: number; totalPages: number }>;

type Filters = Readonly<{
  search: string;
  status: StudentStatus | "";
  academicYearId: string;
  classId: string;
  sectionId: string;
  residentialStatus: ResidentialStatus | "";
  isHifz: "" | "true" | "false";
}>;

const emptyFilters: Filters = {
  search: "",
  status: "ACTIVE",
  academicYearId: "",
  classId: "",
  sectionId: "",
  residentialStatus: "",
  isHifz: "",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Students could not be loaded. Please try again.";

type SelectProps = Readonly<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}>;

const SelectField = ({ id, label, value, onChange, disabled, children }: SelectProps) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    <select
      className={selectClassName}
      disabled={disabled}
      id={id}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  </label>
);

const StudentManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canUpdate = permissionCodes.includes("students.update");
  const ready = branchId !== null && accessToken !== null;
  const pageSize = 20;

  const listParams: StudentListParams = {
    page,
    pageSize,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
    ...(filters.classId ? { classId: filters.classId } : {}),
    ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
    ...(filters.residentialStatus ? { residentialStatus: filters.residentialStatus } : {}),
    ...(filters.isHifz ? { isHifz: filters.isHifz } : {}),
  };

  const studentsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.students.list(branchId ?? "", listParams),
    queryFn: () => listStudents(branchId ?? "", listParams, accessToken ?? ""),
    placeholderData: keepPreviousData,
  });
  const academicYearsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const classesQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.classes.list(branchId ?? ""),
    queryFn: () => listClasses(branchId ?? "", accessToken ?? ""),
  });
  const sectionsQuery = useQuery({
    enabled: ready && filters.academicYearId !== "" && filters.classId !== "",
    queryKey: queryKeys.sections.list(branchId ?? "", filters.academicYearId, filters.classId),
    queryFn: () =>
      listSections(branchId ?? "", filters.academicYearId, filters.classId, accessToken ?? ""),
  });

  if (!accessToken) {
    return (
      <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />
    );
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const academicYears = academicYearsQuery.data?.data ?? [];
  const classes = classesQuery.data?.data ?? [];
  const sections = sectionsQuery.data?.data ?? [];
  const meta = studentsQuery.data?.meta as ListMeta | undefined;
  const students = studentsQuery.data?.data ?? [];

  if (meta && !studentsQuery.isPlaceholderData && meta.totalPages > 0 && page > meta.totalPages) {
    setPage(meta.totalPages);
  }

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]): void => {
    setPage(1);
    setFilters((current) => {
      const next = { ...current, [key]: value };
      // Sections belong to one class and year, so a change there resets the section.
      if (key === "academicYearId" || key === "classId") {
        return { ...next, sectionId: "" };
      }
      return next;
    });
  };

  const applySearch = (event: FormEvent): void => {
    event.preventDefault();
    setFilter("search", searchInput.trim());
  };

  const renderList = (): ReactNode => {
    if (studentsQuery.isPending) {
      return <LoadingState label="Loading students" />;
    }
    if (studentsQuery.isError) {
      return <ErrorState description={getErrorMessage(studentsQuery.error)} title="Students could not be loaded" />;
    }
    if (students.length === 0) {
      return (
        <EmptyState
          description="No students match these filters. New students are added from the Admissions page."
          title="No students found"
        />
      );
    }
    return (
      <div className="space-y-3">
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Student ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Roll</th>
                <th className="px-4 py-3">Primary guardian</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {students.map((student) => (
                <tr className={selectedStudentId === student.id ? "bg-blue-50" : ""} key={student.id}>
                  <td className="px-4 py-3 font-medium">{student.studentNumber}</td>
                  <td className="px-4 py-3">
                    {student.fullName}
                    <span className="block text-xs text-muted-foreground">
                      {[
                        student.residentialStatus ? residentialLabels[student.residentialStatus] : null,
                        student.isHifz ? "Hifz" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {student.currentEnrollment
                      ? `${student.currentEnrollment.class.name}${
                          student.currentEnrollment.section ? ` (${student.currentEnrollment.section.name})` : ""
                        }`
                      : "—"}
                  </td>
                  <td className="px-4 py-3">{student.currentEnrollment?.rollNumber ?? "—"}</td>
                  <td className="px-4 py-3">
                    {student.primaryGuardian ? (
                      <>
                        {student.primaryGuardian.name}
                        <span className="block text-xs text-muted-foreground">
                          {relationLabels[student.primaryGuardian.relation]}
                          {student.primaryGuardian.phone ? ` · ${student.primaryGuardian.phone}` : ""}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        student.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {studentStatusLabels[student.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      onClick={() => setSelectedStudentId(student.id)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Open
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {meta ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p>
              Showing {(meta.page - 1) * meta.pageSize + 1}–
              {Math.min(meta.page * meta.pageSize, meta.total)} of {meta.total} students
            </p>
            <div className="flex gap-2">
              <Button
                disabled={page <= 1 || studentsQuery.isFetching}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={page >= meta.totalPages || studentsQuery.isFetching}
                onClick={() => setPage((current) => current + 1)}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Search students, update profiles and guardians, and assign section and roll numbers."
        title="Students"
      />

      <form className="grid gap-4 md:grid-cols-2 lg:grid-cols-4" onSubmit={applySearch}>
        <SelectField
          id="student-filter-branch"
          label="Branch"
          onChange={(value) => {
            setSelectedBranchId(value);
            setFilters(emptyFilters);
            setSearchInput("");
            setPage(1);
            setSelectedStudentId(null);
          }}
          value={branchId ?? ""}
        >
          {assignedBranches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="student-filter-year"
          label="Academic year"
          onChange={(value) => setFilter("academicYearId", value)}
          value={filters.academicYearId}
        >
          <option value="">All</option>
          {academicYears.map((year) => (
            <option key={year.id} value={year.id}>
              {year.name}
              {year.isCurrent ? " (Current)" : ""}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="student-filter-class"
          label="Class"
          onChange={(value) => setFilter("classId", value)}
          value={filters.classId}
        >
          <option value="">All</option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          disabled={filters.academicYearId === "" || filters.classId === ""}
          id="student-filter-section"
          label="Section"
          onChange={(value) => setFilter("sectionId", value)}
          value={filters.sectionId}
        >
          <option value="">{filters.academicYearId && filters.classId ? "All" : "Select year and class"}</option>
          {sections.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="student-filter-status"
          label="Status"
          onChange={(value) => setFilter("status", value as StudentStatus | "")}
          value={filters.status}
        >
          <option value="">All</option>
          {Object.entries(studentStatusLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="student-filter-residential"
          label="Residential status"
          onChange={(value) => setFilter("residentialStatus", value as ResidentialStatus | "")}
          value={filters.residentialStatus}
        >
          <option value="">All</option>
          {Object.entries(residentialLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="student-filter-hifz"
          label="Hifz"
          onChange={(value) => setFilter("isHifz", value as Filters["isHifz"])}
          value={filters.isHifz}
        >
          <option value="">All</option>
          <option value="true">Hifz only</option>
          <option value="false">Non-Hifz</option>
        </SelectField>
        <label className="block space-y-2 text-sm font-medium" htmlFor="student-filter-search">
          <span className="block">Search</span>
          <Input
            className="h-10"
            id="student-filter-search"
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Name, student ID, phone"
            value={searchInput}
          />
        </label>
        <div className="flex gap-2 lg:col-span-4">
          <Button className="bg-blue-600 text-white hover:bg-blue-700" type="submit">
            Search
          </Button>
          <Button
            className="bg-red-600 text-white hover:bg-red-700"
            onClick={() => {
              setSearchInput("");
              setFilters(emptyFilters);
              setPage(1);
            }}
            type="button"
          >
            Clear filters
          </Button>
        </div>
      </form>

      {selectedStudentId && branchId ? (
        <StudentProfile
          accessToken={accessToken}
          branchId={branchId}
          canUpdate={canUpdate}
          csrfToken={csrfToken}
          key={selectedStudentId}
          onClose={() => setSelectedStudentId(null)}
          studentId={selectedStudentId}
        />
      ) : null}

      {renderList()}
    </section>
  );
};

export { StudentManagement };
