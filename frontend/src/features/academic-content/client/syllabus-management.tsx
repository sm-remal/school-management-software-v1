"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { attachmentAccept, attachmentMaxBytes, formatSize, type Syllabus } from "../types/academic-content.types";
import {
  deleteSyllabus,
  downloadSyllabusFile,
  getContentOptions,
  listSyllabi,
  removeSyllabusFile,
  saveBlob,
  updateSyllabus,
  uploadSyllabusFile,
} from "./academic-content-api";
import { SyllabusForm } from "./syllabus-form";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => (error instanceof ApiError ? error.message : fallback);

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

const SyllabusManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [formFor, setFormFor] = useState<Syllabus | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const canCreate = permissionCodes.includes("academic-content.create");

  const optionsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.academicContent.options(branchId ?? ""),
    queryFn: () => getContentOptions(branchId ?? "", accessToken ?? ""),
  });
  const options = optionsQuery.data?.data;
  const yearId = selectedYearId ?? options?.years[0]?.id ?? "";

  const filters = { academicYearId: yearId, classId, subjectId };
  const listQuery = useQuery({
    enabled: ready && yearId !== "",
    queryKey: queryKeys.academicContent.syllabi(branchId ?? "", filters),
    queryFn: () => listSyllabi(branchId ?? "", filters, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () => void queryClient.invalidateQueries({ queryKey: queryKeys.academicContent.root() });
  const done = (message: string) => {
    setNotice(message);
    setActionError(null);
    refresh();
  };
  const failed = (error: unknown) => {
    setNotice(null);
    setActionError(messageOf(error, "The action could not be completed."));
  };

  const publishMutation = useMutation({
    mutationFn: (syllabus: Syllabus) =>
      updateSyllabus(branchId ?? "", syllabus.id, { isPublished: !syllabus.isPublished }, accessToken ?? "", requireCsrf()),
    onSuccess: (response) => done(response.data.isPublished ? "Syllabus published." : "Syllabus moved back to draft."),
    onError: failed,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSyllabus(branchId ?? "", id, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("Syllabus deleted."),
    onError: failed,
  });
  const removeFileMutation = useMutation({
    mutationFn: (id: string) => removeSyllabusFile(branchId ?? "", id, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("File removed."),
    onError: failed,
  });
  const uploadMutation = useMutation({
    mutationFn: (input: { id: string; file: File }) =>
      uploadSyllabusFile(branchId ?? "", input.id, input.file, accessToken ?? "", requireCsrf()),
    onSuccess: (response) => done(`File attached: ${response.data.fileName}.`),
    onError: failed,
  });
  const downloadMutation = useMutation({
    mutationFn: async (syllabus: Syllabus) => {
      const blob = await downloadSyllabusFile(branchId ?? "", syllabus.id, accessToken ?? "");
      saveBlob(blob, syllabus.file?.fileName ?? "syllabus");
    },
    onError: failed,
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const renderList = (): ReactNode => {
    if (optionsQuery.isPending || (yearId !== "" && listQuery.isPending)) return <LoadingState label="Loading syllabi" />;
    if (optionsQuery.isError) {
      return <ErrorState description={messageOf(optionsQuery.error, "Please try again.")} title="Could not load" />;
    }
    if (!options || options.years.length === 0) {
      return <EmptyState description="Create an active academic year first." title="No academic year" />;
    }
    if (listQuery.isError) {
      return <ErrorState description={messageOf(listQuery.error, "Please try again.")} title="Syllabi could not be loaded" />;
    }
    const rows = listQuery.data?.data ?? [];
    if (rows.length === 0) {
      return <EmptyState description="No syllabus matches these filters yet." title="No syllabus" />;
    }
    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Class</th>
              <th className="px-3 py-3">Subject</th>
              <th className="px-3 py-3">Syllabus</th>
              <th className="px-3 py-3">File</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr className="align-top" key={row.id}>
                <td className="px-3 py-2 whitespace-nowrap">{row.class?.name ?? "All classes"}</td>
                <td className="px-3 py-2">
                  {row.subject.name}
                  <span className="block text-xs text-muted-foreground">{row.subject.code}</span>
                </td>
                <td className="px-3 py-2">
                  <span className="block font-medium">{row.title}</span>
                  {row.description ? (
                    <span className="block max-w-md whitespace-pre-line text-xs text-muted-foreground">{row.description}</span>
                  ) : null}
                  <span className="block text-xs text-muted-foreground">
                    by {row.createdByName ?? "—"} · updated {row.updatedAt.slice(0, 10)}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {row.file ? (
                    <Button
                      disabled={downloadMutation.isPending}
                      onClick={() => downloadMutation.mutate(row)}
                      size="sm"
                      title={row.file.fileName}
                      type="button"
                      variant="outline"
                    >
                      Download ({formatSize(row.file.sizeBytes)})
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">No file</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`border px-2 py-0.5 text-xs ${
                      row.isPublished
                        ? "border-green-300 bg-green-50 text-green-900"
                        : "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    {row.isPublished ? "Published" : "Draft"}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {row.canEdit ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button onClick={() => setFormFor(row)} size="sm" type="button" variant="outline">
                        Edit
                      </Button>
                      <Button
                        disabled={publishMutation.isPending}
                        onClick={() => publishMutation.mutate(row)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {row.isPublished ? "Unpublish" : "Publish"}
                      </Button>
                      <Button
                        disabled={uploadMutation.isPending}
                        onClick={() => {
                          setUploadTarget(row.id);
                          fileInput.current?.click();
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {row.file ? "Replace file" : "Attach file"}
                      </Button>
                      {row.file ? (
                        <ConfirmActionButton
                          confirmLabel="Yes, remove file"
                          confirmMessage="Remove the attached file?"
                          disabled={removeFileMutation.isPending}
                          onConfirm={() => removeFileMutation.mutate(row.id)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Remove file
                        </ConfirmActionButton>
                      ) : null}
                      <ConfirmActionButton
                        confirmLabel="Yes, delete"
                        confirmMessage="Delete this syllabus and its file? This cannot be undone."
                        disabled={deleteMutation.isPending}
                        onConfirm={() => deleteMutation.mutate(row.id)}
                        size="sm"
                        type="button"
                        variant="destructive"
                      >
                        Delete
                      </ConfirmActionButton>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const canAdd = canCreate && options !== undefined && (options.canManage || options.myAssignments.length > 0);

  return (
    <section className="space-y-6">
      <PageHeader
        description="Syllabus for each class and subject. Teachers add syllabi for the subjects they teach; drafts stay hidden from students."
        title="Syllabus"
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Field id="syllabus-branch" label="Branch">
          <select
            className={selectClassName}
            id="syllabus-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setClassId("");
              setSubjectId("");
              setFormFor(null);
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
        <Field id="syllabus-filter-year" label="Academic year">
          <select
            className={selectClassName}
            id="syllabus-filter-year"
            onChange={(event) => setSelectedYearId(event.target.value)}
            value={yearId}
          >
            {(options?.years ?? []).map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " (Current)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field id="syllabus-filter-class" label="Class">
          <select
            className={selectClassName}
            id="syllabus-filter-class"
            onChange={(event) => setClassId(event.target.value)}
            value={classId}
          >
            <option value="">All classes</option>
            {(options?.classes ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="syllabus-filter-subject" label="Subject">
          <select
            className={selectClassName}
            id="syllabus-filter-subject"
            onChange={(event) => setSubjectId(event.target.value)}
            value={subjectId}
          >
            <option value="">All subjects</option>
            {(options?.subjects ?? []).map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {notice ? (
        <p className="border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
          {notice}
        </p>
      ) : null}
      {actionError ? <ErrorState description={actionError} title="Action not completed" /> : null}

      {canAdd && formFor === null ? (
        <Button onClick={() => setFormFor("new")} type="button">
          New syllabus
        </Button>
      ) : null}
      {formFor !== null && options ? (
        <SyllabusForm
          accessToken={accessToken}
          branchId={branchId ?? ""}
          defaultYearId={yearId}
          editing={formFor === "new" ? null : formFor}
          key={formFor === "new" ? "new" : formFor.id}
          onClose={() => setFormFor(null)}
          onSaved={(message) => {
            setFormFor(null);
            done(message);
          }}
          options={options}
          requireCsrf={requireCsrf}
        />
      ) : null}

      {/* One hidden picker shared by the "Attach file" buttons. */}
      <input
        accept={attachmentAccept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file || !uploadTarget) return;
          if (file.size > attachmentMaxBytes) {
            failed(new ApiError(`The file must be ${formatSize(attachmentMaxBytes)} or smaller.`, { status: 413, code: "FILE_TOO_LARGE" }));
            return;
          }
          uploadMutation.mutate({ id: uploadTarget, file });
        }}
        ref={fileInput}
        type="file"
      />

      {renderList()}
    </section>
  );
};

export { SyllabusManagement };
