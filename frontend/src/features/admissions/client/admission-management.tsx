"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  PhotoBox,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { listGroupStreams } from "@/features/group-streams/client/group-stream-api";
import { listMediums } from "@/features/mediums/client/medium-api";
import { listSections } from "@/features/sections/client/section-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type Admission,
  type AdmissionInput,
  type AdmissionListMeta,
  type AdmissionListParams,
  type AdmissionStatus,
  type EnrollResult,
  relationLabels,
  residentialLabels,
} from "../types/admission.types";
import {
  createAdmission,
  enrollAdmission,
  getAdmission,
  getAdmissionPhoto,
  removeAdmissionPhoto,
  uploadAdmissionPhoto,
  listAdmissions,
  reviewAdmission,
  updateAdmission,
} from "./admission-api";
import { AdmissionForm } from "./admission-form";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const statusStyles: Readonly<Record<AdmissionStatus, string>> = {
  DRAFT: "bg-muted text-muted-foreground",
  SUBMITTED: "bg-blue-100 text-blue-800",
  UNDER_REVIEW: "bg-blue-100 text-blue-800",
  APPROVED: "bg-amber-100 text-amber-800",
  REJECTED: "bg-red-100 text-red-800",
  ENROLLED: "bg-green-100 text-green-800",
  CANCELLED: "bg-muted text-muted-foreground",
};

const filterStatuses: readonly AdmissionStatus[] = [
  "SUBMITTED",
  "APPROVED",
  "ENROLLED",
  "REJECTED",
  "CANCELLED",
];

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The admission change could not be completed. Please try again.";

const dhakaToday = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const StatusBadge = ({ status }: Readonly<{ status: AdmissionStatus }>) => (
  <span className={`px-2 py-1 text-xs ${statusStyles[status]}`}>{status}</span>
);

const InfoRow = ({ label, value }: Readonly<{ label: string; value: ReactNode }>) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm">{value || "—"}</dd>
  </div>
);

type ReviewAction = "approve" | "reject" | "cancel";

const reviewActionCopy: Readonly<
  Record<ReviewAction, { label: string; confirm: string; remarksLabel: string; hint: string }>
> = {
  approve: {
    label: "Approve",
    confirm: "Confirm approval",
    remarksLabel: "Note (optional)",
    hint: "For example the admission test or interview result.",
  },
  reject: {
    label: "Reject",
    confirm: "Confirm rejection",
    remarksLabel: "Reason for rejection *",
    hint: "For example: did not pass the admission test, or no seat available.",
  },
  cancel: {
    label: "Cancel application",
    confirm: "Confirm cancellation",
    remarksLabel: "Reason (optional)",
    hint: "Use when the family withdraws the application or it was created by mistake.",
  },
};

type DetailProps = Readonly<{
  admission: Admission;
  branchId: string;
  accessToken: string;
  permissionCodes: readonly string[];
  onEdit: (admission: Admission) => void;
  onChanged: (admission: Admission) => void;
  onClose: () => void;
  requireCsrf: () => string;
}>;

const AdmissionDetail = ({
  admission: summary,
  branchId,
  accessToken,
  permissionCodes,
  onEdit,
  onChanged,
  onClose,
  requireCsrf,
}: DetailProps) => {
  const queryClient = useQueryClient();
  // List rows carry a masked birth registration number; the panel loads the
  // full record. Mutations write their result into the same cache entry.
  const detailKey = queryKeys.admissions.detail(branchId, summary.id);
  const detailQuery = useQuery({
    queryKey: detailKey,
    queryFn: () => getAdmission(branchId, summary.id, accessToken),
  });
  const admission = detailQuery.data?.data ?? summary;
  const storeDetail = (updated: Admission): void => {
    queryClient.setQueryData(detailKey, { success: true, message: "", data: updated });
  };

  const [pendingAction, setPendingAction] = useState<ReviewAction | null>(null);
  const [remarks, setRemarks] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [admissionDate, setAdmissionDate] = useState(dhakaToday);
  const [error, setError] = useState<string | null>(null);
  const [enrolled, setEnrolled] = useState<EnrollResult | null>(null);

  const canUpdate = permissionCodes.includes("admissions.update");
  const canApprove = permissionCodes.includes("admissions.approve");
  const canEnroll = permissionCodes.includes("students.create");
  const canAttachPhoto = permissionCodes.includes("admissions.create");
  const isOpen = admission.status === "SUBMITTED" || admission.status === "APPROVED";

  const sectionsQuery = useQuery({
    enabled:
      admission.status === "APPROVED" &&
      canEnroll &&
      admission.academicYearId !== null &&
      admission.appliedClassId !== null,
    queryKey: queryKeys.sections.list(
      branchId,
      admission.academicYearId ?? "",
      admission.appliedClassId ?? "",
    ),
    queryFn: () =>
      listSections(
        branchId,
        admission.academicYearId ?? "",
        admission.appliedClassId ?? "",
        accessToken,
      ),
  });
  const sections = (sectionsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");

  const reviewMutation = useMutation({
    mutationFn: (action: ReviewAction) =>
      reviewAdmission(
        branchId,
        admission.id,
        action,
        remarks.trim() || null,
        accessToken,
        requireCsrf(),
      ),
    onSuccess: (response) => {
      setError(null);
      setRemarks("");
      setPendingAction(null);
      storeDetail(response.data);
      onChanged(response.data);
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  const enrollMutation = useMutation({
    mutationFn: () =>
      enrollAdmission(
        branchId,
        admission.id,
        {
          sectionId: sectionId || null,
          rollNumber: sectionId && rollNumber.trim() ? rollNumber.trim() : null,
          admissionDate,
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: (response) => {
      setError(null);
      setEnrolled(response.data);
      storeDetail(response.data.admission);
      onChanged(response.data.admission);
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  const busy = reviewMutation.isPending || enrollMutation.isPending;
  const guardianRelation = admission.guardianRelation
    ? relationLabels[admission.guardianRelation]
    : "Guardian";

  return (
    <section
      aria-label={`Application ${admission.applicationNo}`}
      className="space-y-5 border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-start gap-4">
          <PhotoBox
            fetchPhoto={() => getAdmissionPhoto(branchId, admission.id, accessToken)}
            name={admission.applicantName}
            onChanged={async () => {
              await queryClient.invalidateQueries({ queryKey: detailKey });
              await queryClient.invalidateQueries({ queryKey: queryKeys.admissions.all(branchId) });
            }}
            photoFileId={admission.photoFileId}
            queryKey={["admissions", branchId, "photo", admission.id, admission.photoFileId]}
            remove={
              isOpen && canUpdate
                ? () => removeAdmissionPhoto(branchId, admission.id, accessToken, requireCsrf())
                : undefined
            }
            upload={
              isOpen && canAttachPhoto
                ? (file) =>
                    uploadAdmissionPhoto(branchId, admission.id, file, accessToken, requireCsrf())
                : undefined
            }
          />
        <div>
          <h2 className="font-heading text-lg font-semibold">
            {admission.applicantName}
            {admission.applicantNameBn ? (
              <span className="ml-2 font-normal text-muted-foreground" lang="bn">
                {admission.applicantNameBn}
              </span>
            ) : null}
          </h2>
          <p className="text-sm text-muted-foreground">
            {admission.applicationNo} · {admission.academicYear?.name} · Class{" "}
            {admission.appliedClass?.name}
          </p>
          {admission.status === "ENROLLED" ? (
            <p className="mt-1 text-xs text-muted-foreground">
              The applicant photo moved to the student profile on enrollment.
            </p>
          ) : null}
        </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={admission.status} />
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Close
          </Button>
        </div>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <InfoRow label="Date of birth" value={admission.dateOfBirth} />
        <InfoRow label="Gender" value={admission.gender} />
        <InfoRow
          label="Residential status"
          value={admission.residentialStatus ? residentialLabels[admission.residentialStatus] : null}
        />
        <InfoRow label="Hifz" value={admission.isHifz ? "Yes" : "No"} />
        <InfoRow label="Birth registration no." value={admission.birthCertificateNo} />
        <InfoRow
          label="Father"
          value={
            admission.fatherName
              ? `${admission.fatherName}${admission.fatherPhone ? ` · ${admission.fatherPhone}` : ""}`
              : null
          }
        />
        <InfoRow
          label="Mother"
          value={
            admission.motherName
              ? `${admission.motherName}${admission.motherPhone ? ` · ${admission.motherPhone}` : ""}`
              : null
          }
        />
        <InfoRow
          label={`Primary guardian (${guardianRelation})`}
          value={`${admission.guardianName ?? ""} · ${admission.guardianPhone ?? ""}`}
        />
        <InfoRow label="Group / medium" value={[admission.groupStream?.name, admission.medium?.name].filter(Boolean).join(" · ")} />
        <InfoRow label="Previous school" value={admission.previousSchool} />
        <InfoRow label="Present address" value={admission.presentAddress} />
        <InfoRow
          label="Documents received"
          value={admission.documentChecklist.length > 0 ? admission.documentChecklist.join(", ") : null}
        />
        <InfoRow label="Remarks" value={admission.reviewRemarks} />
      </dl>

      {error ? <ErrorState description={error} title="Action failed" /> : null}

      {enrolled ? (
        <div className="border border-green-300 bg-green-50 p-4 text-sm text-green-900" role="status">
          Enrolled as <strong>{enrolled.student.studentNumber}</strong>. Find the student on the
          Students page.
          {enrolled.warnings.includes("SECTION_CAPACITY_EXCEEDED") ? (
            <p className="mt-1 text-amber-800">
              Warning: the selected section is now over its capacity.
            </p>
          ) : null}
        </div>
      ) : null}

      {admission.status === "ENROLLED" && admission.student && !enrolled ? (
        <p className="text-sm">
          Enrolled as <strong>{admission.student.studentNumber}</strong>.
        </p>
      ) : null}

      {admission.status === "APPROVED" && canEnroll ? (
        <form
          className="space-y-3 border border-border p-4"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            enrollMutation.mutate();
          }}
        >
          <h3 className="font-semibold">Enroll as student</h3>
          <p className="text-sm text-muted-foreground">
            A student ID is created automatically. Section and roll can also be given later from the
            Students page.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block space-y-2 text-sm font-medium" htmlFor="enroll-section">
              <span className="block">Section</span>
              <select
                className={selectClassName}
                id="enroll-section"
                onChange={(event) => setSectionId(event.target.value)}
                value={sectionId}
              >
                <option value="">Assign later</option>
                {sections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.capacity ? ` (capacity ${item.capacity})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="enroll-roll">
              <span className="block">Roll number</span>
              <Input
                disabled={!sectionId}
                id="enroll-roll"
                maxLength={20}
                onChange={(event) => setRollNumber(event.target.value)}
                value={rollNumber}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="enroll-date">
              <span className="block">Admission date</span>
              <Input
                id="enroll-date"
                onChange={(event) => setAdmissionDate(event.target.value)}
                type="date"
                value={admissionDate}
              />
            </label>
          </div>
          <Button
            className="bg-green-600 text-white hover:bg-green-700"
            disabled={busy || !admissionDate}
            type="submit"
          >
            {enrollMutation.isPending ? "Enrolling…" : "Enroll student"}
          </Button>
        </form>
      ) : null}

      {isOpen && (canApprove || canUpdate) && pendingAction === null ? (
        <div className="flex flex-wrap gap-2">
          {admission.status === "SUBMITTED" && canUpdate ? (
            <Button disabled={busy} onClick={() => onEdit(admission)} type="button" variant="outline">
              Edit
            </Button>
          ) : null}
          {admission.status === "SUBMITTED" && canApprove ? (
            <Button
              className="bg-green-600 text-white hover:bg-green-700"
              disabled={busy}
              onClick={() => setPendingAction("approve")}
              type="button"
            >
              Approve
            </Button>
          ) : null}
          {canApprove ? (
            <Button
              disabled={busy}
              onClick={() => setPendingAction("reject")}
              type="button"
              variant="destructive"
            >
              Reject
            </Button>
          ) : null}
          {canUpdate ? (
            <Button
              disabled={busy}
              onClick={() => setPendingAction("cancel")}
              type="button"
              variant="outline"
            >
              Cancel application
            </Button>
          ) : null}
        </div>
      ) : null}

      {pendingAction ? (
        <form
          className="space-y-3 border border-border p-4"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            reviewMutation.mutate(pendingAction);
          }}
        >
          <h3 className="font-semibold">{reviewActionCopy[pendingAction].label}</h3>
          <label className="block space-y-2 text-sm font-medium" htmlFor="admission-remarks">
            <span className="block">{reviewActionCopy[pendingAction].remarksLabel}</span>
            <Input
              autoFocus
              id="admission-remarks"
              maxLength={500}
              onChange={(event) => setRemarks(event.target.value)}
              value={remarks}
            />
            <span className="block text-xs font-normal text-muted-foreground">
              {reviewActionCopy[pendingAction].hint}
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              className={
                pendingAction === "approve" ? "bg-green-600 text-white hover:bg-green-700" : undefined
              }
              disabled={busy || (pendingAction === "reject" && remarks.trim() === "")}
              type="submit"
              variant={pendingAction === "reject" ? "destructive" : "default"}
            >
              {reviewMutation.isPending ? "Saving…" : reviewActionCopy[pendingAction].confirm}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setPendingAction(null);
                setRemarks("");
              }}
              type="button"
              variant="outline"
            >
              Back
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
};

type Filters = Readonly<{
  search: string;
  status: AdmissionStatus | "";
  academicYearId: string;
  appliedClassId: string;
}>;

const emptyFilters: Filters = { search: "", status: "", academicYearId: "", appliedClassId: "" };

const AdmissionManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [formMode, setFormMode] = useState<"closed" | "create" | "edit">("closed");
  const [selected, setSelected] = useState<Admission | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("admissions.create");
  const ready = branchId !== null && accessToken !== null;
  const pageSize = 20;

  const listParams: AdmissionListParams = {
    page,
    pageSize,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
    ...(filters.appliedClassId ? { appliedClassId: filters.appliedClassId } : {}),
  };

  const admissionsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.admissions.list(branchId ?? "", listParams),
    queryFn: () => listAdmissions(branchId ?? "", listParams, accessToken ?? ""),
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
  const groupStreamsQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.groupStreams.list(),
    queryFn: () => listGroupStreams(accessToken ?? ""),
  });
  const mediumsQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.mediums.list(),
    queryFn: () => listMediums(accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) {
      throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    }
    return csrfToken;
  };

  const refreshList = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.admissions.all(branchId) });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async ({ input, photo }: { input: AdmissionInput; photo: File | null }) => {
      if (!branchId || !accessToken) {
        throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      }
      const saved = (
        formMode === "edit" && selected
          ? await updateAdmission(branchId, selected.id, input, accessToken, requireCsrf())
          : await createAdmission(branchId, input, accessToken, requireCsrf())
      ).data;
      if (!photo) {
        return { admission: saved, photoError: null };
      }
      // The application exists now, so the photo can be attached to it. A
      // failed photo upload does not undo the saved application.
      try {
        const uploaded = await uploadAdmissionPhoto(
          branchId,
          saved.id,
          photo,
          accessToken,
          requireCsrf(),
        );
        return {
          admission: { ...saved, photoFileId: uploaded.data.photoFileId },
          photoError: null,
        };
      } catch (error) {
        return { admission: saved, photoError: getErrorMessage(error) };
      }
    },
    onSuccess: async ({ admission, photoError }) => {
      await refreshList();
      if (branchId) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.admissions.detail(branchId, admission.id),
        });
      }
      setActionError(
        photoError
          ? `The application was saved, but the photo could not be uploaded: ${photoError} You can add it from the application below.`
          : null,
      );
      setFormMode("closed");
      setSelected(admission);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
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
  const activeYears = academicYears.filter((year) => year.status === "ACTIVE");
  const classes = classesQuery.data?.data ?? [];
  const activeClasses = classes.filter((item) => item.status === "ACTIVE");
  const groupStreams = (groupStreamsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const mediums = (mediumsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const defaultYearId =
    activeYears.find((year) => year.isCurrent)?.id ?? activeYears[0]?.id ?? "";
  const meta = admissionsQuery.data?.meta as AdmissionListMeta | undefined;
  const admissions = admissionsQuery.data?.data ?? [];

  if (meta && !admissionsQuery.isPlaceholderData && meta.totalPages > 0 && page > meta.totalPages) {
    setPage(meta.totalPages);
  }

  const applyFilters = (event: FormEvent): void => {
    event.preventDefault();
    setPage(1);
    setFilters((current) => ({ ...current, search: searchInput.trim() }));
  };

  const renderList = (): ReactNode => {
    if (admissionsQuery.isPending) {
      return <LoadingState label="Loading admission applications" />;
    }
    if (admissionsQuery.isError) {
      return (
        <ErrorState
          description={getErrorMessage(admissionsQuery.error)}
          title="Applications could not be loaded"
        />
      );
    }
    if (admissions.length === 0) {
      return (
        <EmptyState
          description="No applications match these filters. Use New application to add one."
          title="No admission applications"
        />
      );
    }
    return (
      <div className="space-y-3">
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Application</th>
                <th className="px-4 py-3">Applicant</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Guardian</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {admissions.map((item) => (
                <tr className={selected?.id === item.id ? "bg-blue-50" : ""} key={item.id}>
                  <td className="px-4 py-3">
                    <span className="block font-medium">{item.applicationNo}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.createdAt.slice(0, 10)}
                    </span>
                  </td>
                  <td className="px-4 py-3">{item.applicantName}</td>
                  <td className="px-4 py-3">
                    {item.appliedClass?.name ?? "—"}
                    <span className="block text-xs text-muted-foreground">
                      {item.academicYear?.name}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {item.guardianName}
                    <span className="block text-xs text-muted-foreground">{item.guardianPhone}</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      onClick={() => {
                        setFormMode("closed");
                        setSelected(item);
                      }}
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
              {Math.min(meta.page * meta.pageSize, meta.total)} of {meta.total} applications
            </p>
            <div className="flex gap-2">
              <Button
                disabled={page <= 1 || admissionsQuery.isFetching}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={page >= meta.totalPages || admissionsQuery.isFetching}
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
        actions={
          canCreate ? (
            <Button
              className="bg-green-600 text-white hover:bg-green-700"
              disabled={activeYears.length === 0 || activeClasses.length === 0}
              onClick={() => {
                setActionError(null);
                setSelected(null);
                setFormMode("create");
              }}
              type="button"
            >
              New application
            </Button>
          ) : undefined
        }
        description="Record offline admission applications, approve them, and enroll approved applicants as students."
        title="Admissions"
      />

      <form className="grid gap-4 md:grid-cols-2 lg:grid-cols-5" onSubmit={applyFilters}>
        <label className="block space-y-2 text-sm font-medium" htmlFor="admission-filter-branch">
          <span className="block">Branch</span>
          <select
            className={selectClassName}
            id="admission-filter-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setFilters(emptyFilters);
              setSearchInput("");
              setPage(1);
              setSelected(null);
              setFormMode("closed");
            }}
            value={branchId ?? ""}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="admission-filter-status">
          <span className="block">Status</span>
          <select
            className={selectClassName}
            id="admission-filter-status"
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({ ...current, status: event.target.value as AdmissionStatus | "" }));
            }}
            value={filters.status}
          >
            <option value="">All</option>
            {filterStatuses.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="admission-filter-year">
          <span className="block">Academic year</span>
          <select
            className={selectClassName}
            id="admission-filter-year"
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({ ...current, academicYearId: event.target.value }));
            }}
            value={filters.academicYearId}
          >
            <option value="">All</option>
            {academicYears.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="admission-filter-class">
          <span className="block">Class</span>
          <select
            className={selectClassName}
            id="admission-filter-class"
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({ ...current, appliedClassId: event.target.value }));
            }}
            value={filters.appliedClassId}
          >
            <option value="">All</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="admission-filter-search">
          <span className="block">Search</span>
          <Input
            className="h-10"
            id="admission-filter-search"
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Name, application no., phone"
            value={searchInput}
          />
        </label>
        <div className="flex gap-2 lg:col-span-5">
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

      {actionError ? <ErrorState description={actionError} title="Application could not be saved" /> : null}

      {formMode !== "closed" ? (
        <AdmissionForm
          academicYears={activeYears}
          classes={activeClasses}
          defaultAcademicYearId={defaultYearId}
          editing={formMode === "edit" ? selected : null}
          groupStreams={groupStreams}
          isSaving={saveMutation.isPending}
          key={formMode === "edit" ? (selected?.id ?? "edit") : "create"}
          mediums={mediums}
          onCancel={() => setFormMode("closed")}
          canAttachPhoto={canCreate}
          onSubmit={(input, photo) => saveMutation.mutate({ input, photo })}
        />
      ) : null}

      {selected && formMode === "closed" && branchId ? (
        <AdmissionDetail
          accessToken={accessToken}
          admission={selected}
          branchId={branchId}
          key={selected.id}
          onChanged={async (admission) => {
            setSelected(admission);
            await refreshList();
            await queryClient.invalidateQueries({ queryKey: queryKeys.students.all(branchId) });
          }}
          onClose={() => setSelected(null)}
          onEdit={(full) => {
            setActionError(null);
            setSelected(full);
            setFormMode("edit");
          }}
          permissionCodes={permissionCodes}
          requireCsrf={requireCsrf}
        />
      ) : null}

      {renderList()}
    </section>
  );
};

export { AdmissionManagement };
