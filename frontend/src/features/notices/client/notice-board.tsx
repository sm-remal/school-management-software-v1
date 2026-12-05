"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  attachmentAccept,
  attachmentMaxBytes,
  audienceLabels,
  describeDates,
  formatSize,
  type Notice,
  type NoticeState,
  type NoticeStatusAction,
  type NoticeType,
  noticeStates,
  noticeTypes,
  stateClassNames,
  stateLabels,
  statusActionsFor,
  typeLabels,
} from "../types/notice.types";
import {
  changeNoticeStatus,
  deleteNotice,
  downloadNoticeFile,
  listNotices,
  removeNoticeFile,
  uploadNoticeFile,
} from "./notice-api";
import { NoticeForm } from "./notice-form";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => (error instanceof ApiError ? error.message : fallback);

const actionLabels: Readonly<Record<NoticeStatusAction, string>> = {
  publish: "Publish",
  unpublish: "Back to draft",
  archive: "Archive",
};
const actionDone: Readonly<Record<NoticeStatusAction, string>> = {
  publish: "Notice published.",
  unpublish: "Notice moved back to draft.",
  archive: "Notice archived.",
};

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

const Badge = ({ className, children }: Readonly<{ className: string; children: ReactNode }>) => (
  <span className={`border px-2 py-0.5 text-xs ${className}`}>{children}</span>
);

const NoticeBoard = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes, globalPermissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [state, setState] = useState<NoticeState | "">("");
  const [type, setType] = useState<NoticeType | "">("");
  const [search, setSearch] = useState("");
  const [formFor, setFormFor] = useState<Notice | "new" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const branchName = assignedBranches.find((branch) => branch.id === branchId)?.name ?? "This branch";
  const ready = branchId !== null && accessToken !== null;
  // UX hints only; the server checks every action.
  const canCreate = permissionCodes.includes("notices.create");
  const canPublish = permissionCodes.includes("notices.publish");
  const canWriteOrganizationWide = globalPermissionCodes.includes("notices.create");
  const canManage = canCreate || canPublish || permissionCodes.includes("notices.update");

  const filters = { state, type, search: search.trim() };
  const listQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.notices.list(branchId ?? "", filters),
    queryFn: () => listNotices(branchId ?? "", filters, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.notices.root() });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const done = (text: string) => {
    setMessage(text);
    setActionError(null);
    refresh();
  };
  const failed = (error: unknown) => {
    setMessage(null);
    setActionError(messageOf(error, "The action could not be completed."));
  };

  const statusMutation = useMutation({
    mutationFn: (input: { id: string; action: NoticeStatusAction; sendSms?: boolean }) =>
      changeNoticeStatus(branchId ?? "", input.id, input.action, accessToken ?? "", requireCsrf(), input.sendSms ?? false),
    onSuccess: (response, input) =>
      done(
        input.action === "publish" && response.data.state === "SCHEDULED"
          ? `Notice scheduled; it goes live on ${response.data.publishOn}.`
          : actionDone[input.action],
      ),
    onError: failed,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteNotice(branchId ?? "", id, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("Draft deleted."),
    onError: failed,
  });
  const removeFileMutation = useMutation({
    mutationFn: (id: string) => removeNoticeFile(branchId ?? "", id, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("File removed."),
    onError: failed,
  });
  const uploadMutation = useMutation({
    mutationFn: (input: { id: string; file: File }) =>
      uploadNoticeFile(branchId ?? "", input.id, input.file, accessToken ?? "", requireCsrf()),
    onSuccess: (response) => done(`File attached: ${response.data.fileName}.`),
    onError: failed,
  });
  const downloadMutation = useMutation({
    mutationFn: async (notice: Notice) => {
      const blob = await downloadNoticeFile(branchId ?? "", notice.id, accessToken ?? "");
      saveBlob(blob, notice.file?.fileName ?? "notice");
    },
    onError: failed,
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const renderNotice = (notice: Notice) => (
    <article
      className={`space-y-3 border bg-card p-4 ${notice.isUrgent ? "border-red-300" : "border-border"}`}
      key={notice.id}
    >
      <div className="flex flex-wrap items-center gap-2">
        {notice.isPinned ? <Badge className="border-primary/40 bg-primary/10 text-foreground">Pinned</Badge> : null}
        {notice.isUrgent ? <Badge className="border-red-300 bg-red-50 text-red-900">Urgent</Badge> : null}
        <Badge className="border-border bg-background text-foreground">{typeLabels[notice.type]}</Badge>
        {notice.state === "LIVE" ? null : <Badge className={stateClassNames[notice.state]}>{stateLabels[notice.state]}</Badge>}
        <span className="text-xs text-muted-foreground">
          {notice.isOrganizationWide ? "All branches" : (notice.branch?.name ?? "")}
        </span>
      </div>
      <h3 className="text-base font-semibold">{notice.title}</h3>
      <p className="whitespace-pre-line text-sm">{notice.body}</p>
      <p className="text-xs text-muted-foreground">
        For {notice.audiences.map((audience) => audienceLabels[audience]).join(", ")}
        {describeDates(notice) ? ` · ${describeDates(notice)}` : ""} · by {notice.createdByName ?? "—"}
      </p>
      <div className="flex flex-wrap gap-2">
        {notice.file ? (
          <Button
            disabled={downloadMutation.isPending}
            onClick={() => downloadMutation.mutate(notice)}
            size="sm"
            title={notice.file.fileName}
            type="button"
            variant="outline"
          >
            Download attachment ({formatSize(notice.file.sizeBytes)})
          </Button>
        ) : null}
        {notice.canEdit ? (
          <>
            <Button onClick={() => setFormFor(notice)} size="sm" type="button" variant="outline">
              Edit
            </Button>
            <Button
              disabled={uploadMutation.isPending}
              onClick={() => {
                setUploadTarget(notice.id);
                fileInput.current?.click();
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              {notice.file ? "Replace file" : "Attach file"}
            </Button>
            {notice.file ? (
              <ConfirmActionButton
                confirmLabel="Yes, remove file"
                confirmMessage="Remove the attached file?"
                disabled={removeFileMutation.isPending}
                onConfirm={() => removeFileMutation.mutate(notice.id)}
                size="sm"
                type="button"
                variant="outline"
              >
                Remove file
              </ConfirmActionButton>
            ) : null}
          </>
        ) : null}
        {statusActionsFor(notice).map((action) =>
          action === "publish" ? (
            <span className="inline-flex gap-2" key={action}>
              <Button
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate({ id: notice.id, action })}
                size="sm"
                type="button"
              >
                {actionLabels[action]}
              </Button>
              <ConfirmActionButton
                confirmLabel="Yes, publish and send"
                confirmMessage="Publish and send this notice by SMS to its audience (parents through the main guardian, teachers, staff)? Only if the New notice SMS is switched on."
                disabled={statusMutation.isPending}
                onConfirm={() => statusMutation.mutate({ id: notice.id, action, sendSms: true })}
                size="sm"
                type="button"
                variant="outline"
              >
                Publish + SMS
              </ConfirmActionButton>
            </span>
          ) : (
            <ConfirmActionButton
              confirmLabel={`Yes, ${actionLabels[action].toLowerCase()}`}
              confirmMessage={
                action === "archive"
                  ? "Archive this notice? It leaves the board but stays in the records."
                  : "Move this notice back to draft? It leaves the board until published again."
              }
              disabled={statusMutation.isPending}
              key={action}
              onConfirm={() => statusMutation.mutate({ id: notice.id, action })}
              size="sm"
              type="button"
              variant="outline"
            >
              {actionLabels[action]}
            </ConfirmActionButton>
          ),
        )}
        {notice.canDelete ? (
          <ConfirmActionButton
            confirmLabel="Yes, delete"
            confirmMessage="Delete this draft and its file? This cannot be undone."
            disabled={deleteMutation.isPending}
            onConfirm={() => deleteMutation.mutate(notice.id)}
            size="sm"
            type="button"
            variant="destructive"
          >
            Delete
          </ConfirmActionButton>
        ) : null}
      </div>
    </article>
  );

  const renderList = (): ReactNode => {
    if (listQuery.isPending) return <LoadingState label="Loading notices" />;
    if (listQuery.isError) {
      return <ErrorState description={messageOf(listQuery.error, "Please try again.")} title="Notices could not be loaded" />;
    }
    const rows = listQuery.data?.data ?? [];
    if (rows.length === 0) {
      return (
        <EmptyState
          description={state || type || search.trim() ? "No notice matches these filters." : "There are no notices on the board yet."}
          title="No notices"
        />
      );
    }
    return <div className="space-y-3">{rows.map(renderNotice)}</div>;
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Notices for this branch and for all branches. Drafts and scheduled notices are visible only to the people who manage notices."
        title="Notice board"
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {assignedBranches.length > 1 ? (
          <Field id="notice-branch" label="Branch">
            <select
              className={selectClassName}
              id="notice-branch"
              onChange={(event) => {
                setSelectedBranchId(event.target.value);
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
        ) : null}
        {canManage ? (
          <Field id="notice-filter-state" label="Status">
            <select
              className={selectClassName}
              id="notice-filter-state"
              onChange={(event) => setState(event.target.value as NoticeState | "")}
              value={state}
            >
              <option value="">All</option>
              {noticeStates.map((item) => (
                <option key={item} value={item}>
                  {stateLabels[item]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field id="notice-filter-type" label="Type">
          <select
            className={selectClassName}
            id="notice-filter-type"
            onChange={(event) => setType(event.target.value as NoticeType | "")}
            value={type}
          >
            <option value="">All types</option>
            {noticeTypes.map((item) => (
              <option key={item} value={item}>
                {typeLabels[item]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="notice-search" label="Search title">
          <Input id="notice-search" maxLength={100} onChange={(event) => setSearch(event.target.value)} value={search} />
        </Field>
      </div>

      {message ? (
        <p className="border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
          {message}
        </p>
      ) : null}
      {actionError ? <ErrorState description={actionError} title="Action not completed" /> : null}

      {canCreate && formFor === null ? (
        <Button onClick={() => setFormFor("new")} type="button">
          New notice
        </Button>
      ) : null}
      {formFor !== null ? (
        <NoticeForm
          accessToken={accessToken}
          branchId={branchId ?? ""}
          branchName={branchName}
          canPublish={canPublish}
          canWriteOrganizationWide={canWriteOrganizationWide}
          editing={formFor === "new" ? null : formFor}
          key={formFor === "new" ? "new" : formFor.id}
          onClose={() => setFormFor(null)}
          onSaved={(text) => {
            setFormFor(null);
            done(text);
          }}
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

export { NoticeBoard };
