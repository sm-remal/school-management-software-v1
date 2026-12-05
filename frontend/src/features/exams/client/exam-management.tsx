"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { AdmitCardPanel } from "@/features/exam-dues/client/admit-card-panel";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { ExamPanel } from "./exam-panel";
import { Field, messageOf, type PanelSession, selectClassName } from "./exam-shared";
import { ExamTypePanel } from "./exam-type-panel";
import { GradingScalePanel } from "./grading-scale-panel";
import { SemesterPanel } from "./semester-panel";

type Tab = "exams" | "semesters" | "types" | "grading" | "admit-cards";

const tabs: readonly { id: Tab; label: string }[] = [
  { id: "exams", label: "Exams" },
  { id: "semesters", label: "Semesters" },
  { id: "types", label: "Exam types" },
  { id: "grading", label: "Grading scale" },
  { id: "admit-cards", label: "Admit cards" },
];

// Exam setup (Phase 7.1): semesters, exam types and exams of a branch and year.
const ExamManagement = () => {
  const { accessToken, assignedBranches, csrfToken, globalPermissionCodes, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("exams");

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

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const years = yearsQuery.data?.data ?? [];
  const academicYearId =
    selectedYearId ?? years.find((year) => year.isCurrent)?.id ?? years[0]?.id ?? null;

  const requireCsrf = () => {
    if (!csrfToken) {
      throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    }
    return csrfToken;
  };

  const session: PanelSession | null = academicYearId
    ? {
        branchId,
        academicYearId,
        accessToken,
        requireCsrf,
        canCreate: permissionCodes.includes("exams.create"),
        canUpdate: permissionCodes.includes("exams.update"),
        canDelete: permissionCodes.includes("exams.deactivate"),
      }
    : null;

  const renderBody = () => {
    // The grading scale is organization-wide: changing it needs an
    // organization-wide grant, and it does not depend on the branch or year.
    if (tab === "grading") {
      return (
        <GradingScalePanel
          accessToken={accessToken}
          canCreate={globalPermissionCodes.includes("exams.create")}
          canDelete={globalPermissionCodes.includes("exams.deactivate")}
          canUpdate={globalPermissionCodes.includes("exams.update")}
          requireCsrf={requireCsrf}
        />
      );
    }
    if (yearsQuery.isPending || classesQuery.isPending) return <LoadingState label="Loading exam setup" />;
    const loadError = yearsQuery.error ?? classesQuery.error;
    if (loadError) {
      return <ErrorState description={messageOf(loadError, "Please try again.")} title="Exam setup could not be loaded" />;
    }
    if (!session) {
      return (
        <EmptyState description="Create an academic year for this branch first." title="No academic year found" />
      );
    }
    if (tab === "semesters") return <SemesterPanel key={`${branchId}-${academicYearId}`} session={session} />;
    if (tab === "types") return <ExamTypePanel key={branchId} session={session} />;
    if (tab === "admit-cards") return <AdmitCardPanel key={`${branchId}-${academicYearId}`} session={session} />;
    return (
      <ExamPanel
        classes={classesQuery.data?.data ?? []}
        key={`${branchId}-${academicYearId}`}
        session={session}
      />
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Set up the semesters, exam types, exams and grading scale, and print admit cards."
        title="Exams"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Field id="exam-branch" label="Branch">
          <select
            className={selectClassName}
            id="exam-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
            }}
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="exam-year" label="Academic year">
          <select
            className={selectClassName}
            disabled={years.length === 0}
            id="exam-year"
            onChange={(event) => setSelectedYearId(event.target.value)}
            value={academicYearId ?? ""}
          >
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " (Current)" : ""}
                {year.status === "ACTIVE" ? "" : " — inactive"}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {tabs.map((item) => (
          <Button
            aria-selected={tab === item.id}
            key={item.id}
            onClick={() => setTab(item.id)}
            role="tab"
            type="button"
            variant={tab === item.id ? "default" : "outline"}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {renderBody()}
    </section>
  );
};

export { ExamManagement };
