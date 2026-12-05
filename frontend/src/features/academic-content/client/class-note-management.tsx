"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  attachmentAccept,
  attachmentMaxBytes,
  type ClassNote,
  describeAvailability,
  formatSize,
} from "../types/academic-content.types";
import {
  deleteClassNote,
  downloadClassNoteFile,
  getContentOptions,
  listClassNotes,
  removeClassNoteFile,
  saveBlob,
  updateClassNote,
  uploadClassNoteFile,
} from "./academic-content-api";
import { ClassNoteForm } from "./class-note-form";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

const messageOf = (error: unknown, fallback: string): string => (error instanceof ApiError ? error.message : fallback);

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

const ClassNoteManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [formFor, setFormFor] = useState<ClassNote | "new" | null>(null);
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
  const filterSections = (options?.sections ?? []).filter(
    (section) => section.academicYearId === yearId && (classId === "" || section.classId === classId),
  );

  const filters = { academicYearId: yearId, classId, sectionId, subjectId };
  const listQuery = useQuery({
    enabled: ready && yearId !== "",
    queryKey: queryKeys.academicContent.classNotes(branchId ?? "", filters),
    queryFn: () => listClassNotes(branchId ?? "", filters, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const done = (message: string) => {
    setNotice(message);
    setActionError(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.academicContent.root() });
  };
  const failed = (error: unknown) => {
    setNotice(null);
    setActionError(messageOf(error, "The action could not be completed."));
  };

  const publishMutation = useMutation({
    mutationFn: (note: ClassNote) =>
      updateClassNote(branchId ?? "", note.id, { isPublished: !note.isPublished }, accessToken ?? "", requireCsrf()),
    onSuccess: (response) => done(response.data.isPublished ? "Note published." : "Note moved back to draft."),
    onError: failed,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteClassNote(branchId ?? "", id, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("Class note deleted."),
    onError: failed,
  });
  const removeFileMutation = useMutation({
    mutationFn: (id: string) => removeClassNoteFile(branchId ?? "", id, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("File removed."),
    onError: failed,
  });
  const uploadMutation = useMutation({
    mutationFn: (input: { id: string; file: File }) =>
      uploadClassNoteFile(branchId ?? "", input.id, input.file, accessToken ?? "", requireCsrf()),
    onSuccess: (response) => done(`File attached: ${response.data.fileName}.`),
    onError: failed,
  });
  const downloadMutation = useMutation({
    mutationFn: async (note: ClassNote) => {
      const blob = await downloadClassNoteFile(branchId ?? "", note.id, accessToken ?? "");
      saveBlob(blob, note.file?.fileName ?? "class-note");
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
    if (optionsQuery.isPending || (yearId !== "" && listQuery.isPending)) return <LoadingState label="Loading class notes" />;
    if (optionsQuery.isError) {
      return <ErrorState description={messageOf(optionsQuery.error, "Please try again.")} title="Could not load" />;
    }
    if (!options || options.years.length === 0) {
      return <EmptyState description="Create an active academic year first." title="No academic year" />;
    }
    if (listQuery.isError) {
      return <ErrorState description={messageOf(listQuery.error, "Please try again.")} title="Class notes could not be loaded" />;
    }
    const rows = listQuery.data?.data ?? [];
    if (rows.length === 0) {
      return <EmptyState description="No class note matches these filters yet." title="No class notes" />;
    }
    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Class / Section</th>
              <th className="px-3 py-3">Subject</th>
              <th className="px-3 py-3">Note</th>
              <th className="px-3 py-3">Attached</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr className="align-top" key={row.id}>
                <td className="px-3 py-2 whitespace-nowrap">
                  {row.class?.name ?? "—"}
                  <span className="block text-xs text-muted-foreground">Section {row.section?.name ?? "—"}</span>
                </td>
                <td className="px-3 py-2">
                  {row.subject?.name ?? "—"}
                  <span className="block text-xs text-muted-foreground">{row.subject?.code}</span>
                </td>
                <td className="px-3 py-2">
                  <span className="block font-medium">{row.title}</span>
                  {row.content ? (
                    <span className="block max-w-md whitespace-pre-line text-xs text-muted-foreground">{row.content}</span>
                  ) : null}
                  <span className="block text-xs text-muted-foreground">
                    Available: {describeAvailability(row.availableFrom, row.availableTo)} · by {row.createdByName ?? "—"}
                  </span>
                </td>
                <td className="space-y-1 px-3 py-2">
                  {row.linkUrl ? (
                    <a
                      className="block text-xs text-primary underline underline-offset-2"
                      href={row.linkUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                      title={row.linkUrl}
                    >
                      Open link ↗
                    </a>
                  ) : null}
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
                  ) : null}
                  {!row.linkUrl && !row.file ? <span className="text-xs text-muted-foreground">—</span> : null}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`border px-2 py-0.5 text-xs ${
                      row.isPublished ? "border-green-300 bg-green-50 text-green-900" : "border-border bg-muted text-muted-foreground"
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
                        confirmMessage="Delete this note and its file? This cannot be undone."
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

  const canAdd =
    canCreate &&
    options !== undefined &&
    (options.canManage || options.myAssignments.some((assignment) => assignment.sectionId !== undefined));

  return (
    <section className="space-y-6">
      <PageHeader
        description="Notes, links and files for a section and subject. Teachers post for the sections they teach; drafts stay hidden from students."
        title="Class notes"
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Field id="note-filter-branch" label="Branch">
          <select
            className={selectClassName}
            id="note-filter-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setClassId("");
              setSectionId("");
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
        <Field id="note-filter-year" label="Academic year">
          <select
            className={selectClassName}
            id="note-filter-year"
            onChange={(event) => {
              setSelectedYearId(event.target.value);
              setSectionId("");
            }}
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
        <Field id="note-filter-class" label="Class">
          <select
            className={selectClassName}
            id="note-filter-class"
            onChange={(event) => {
              setClassId(event.target.value);
              setSectionId("");
            }}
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
        <Field id="note-filter-section" label="Section">
          <select
            className={selectClassName}
            disabled={classId === ""}
            id="note-filter-section"
            onChange={(event) => setSectionId(event.target.value)}
            value={sectionId}
          >
            <option value="">All sections</option>
            {filterSections.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="note-filter-subject" label="Subject">
          <select
            className={selectClassName}
            id="note-filter-subject"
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
          New class note
        </Button>
      ) : null}
      {formFor !== null && options ? (
        <ClassNoteForm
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

export { ClassNoteManagement };
