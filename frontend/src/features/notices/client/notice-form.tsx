"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/shared/api-error";
import {
  attachmentAccept,
  attachmentMaxBytes,
  audienceLabels,
  formatSize,
  type Notice,
  type NoticeAudience,
  noticeAudiences,
  type NoticeType,
  noticeTypes,
  typeLabels,
} from "../types/notice.types";
import { changeNoticeStatus, createNotice, updateNotice, uploadNoticeFile } from "./notice-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

type NoticeFormProps = Readonly<{
  branchId: string;
  branchName: string;
  accessToken: string;
  editing: Notice | null;
  // UX hints only; the server decides.
  canWriteOrganizationWide: boolean;
  canPublish: boolean;
  requireCsrf: () => string;
  onSaved: (message: string) => void;
  onClose: () => void;
}>;

const NoticeForm = ({
  branchId,
  branchName,
  accessToken,
  editing,
  canWriteOrganizationWide,
  canPublish,
  requireCsrf,
  onSaved,
  onClose,
}: NoticeFormProps) => {
  const [organizationWide, setOrganizationWide] = useState(editing?.isOrganizationWide ?? false);
  const [type, setType] = useState<NoticeType>(editing?.type ?? "GENERAL");
  const [audiences, setAudiences] = useState<readonly NoticeAudience[]>(
    editing?.audiences ?? ["STUDENTS", "PARENTS", "TEACHERS", "STAFF"],
  );
  const [title, setTitle] = useState(editing?.title ?? "");
  const [body, setBody] = useState(editing?.body ?? "");
  const [publishOn, setPublishOn] = useState(editing?.publishOn ?? "");
  const [expiresOn, setExpiresOn] = useState(editing?.expiresOn ?? "");
  const [isPinned, setIsPinned] = useState(editing?.isPinned ?? false);
  const [isUrgent, setIsUrgent] = useState(editing?.isUrgent ?? false);
  const [sendSms, setSendSms] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileTooLarge = file !== null && file.size > attachmentMaxBytes;
  const rangeInvalid = publishOn !== "" && expiresOn !== "" && expiresOn < publishOn;
  // Publishing from the form is offered for new notices and drafts.
  const offerPublish = canPublish && (editing === null || editing.status === "DRAFT");

  const saveMutation = useMutation({
    mutationFn: async (publish: boolean) => {
      const csrf = requireCsrf();
      const fields = {
        type,
        audiences,
        title: title.trim(),
        body: body.trim(),
        isPinned,
        isUrgent,
        publishOn: publishOn || null,
        expiresOn: expiresOn || null,
      };
      const saved = editing
        ? await updateNotice(branchId, editing.id, fields, accessToken, csrf)
        : await createNotice(branchId, { ...fields, organizationWide }, accessToken, csrf);
      const notes: string[] = [];
      // The file goes up after the notice exists (it needs a record to attach to).
      if (file) {
        try {
          await uploadNoticeFile(branchId, saved.data.id, file, accessToken, csrf);
        } catch (uploadError) {
          const reason = uploadError instanceof ApiError ? uploadError.message : "the upload failed";
          notes.push(`the file was not attached (${reason}); use "Attach file" in the list to try again`);
        }
      }
      if (publish) {
        try {
          const published = await changeNoticeStatus(branchId, saved.data.id, "publish", accessToken, csrf, sendSms);
          if (published.data.state === "SCHEDULED") notes.push(`it goes live on ${published.data.publishOn}`);
        } catch (publishError) {
          const reason = publishError instanceof ApiError ? publishError.message : "publishing failed";
          notes.push(`it was not published (${reason})`);
        }
      }
      const base = editing ? "Notice updated" : publish ? "Notice saved and published" : "Notice saved as a draft";
      return notes.length ? `${base}, but ${notes.join("; ")}.` : `${base}.`;
    },
    onSuccess: (message) => {
      setError(null);
      onSaved(message);
    },
    onError: (mutationError) =>
      setError(mutationError instanceof ApiError ? mutationError.message : "The notice could not be saved."),
  });

  const ready =
    title.trim().length >= 3 && body.trim().length > 0 && audiences.length > 0 && !rangeInvalid && !fileTooLarge;

  const toggleAudience = (audience: NoticeAudience, checked: boolean) =>
    setAudiences((current) =>
      checked ? noticeAudiences.filter((item) => item === audience || current.includes(item)) : current.filter((item) => item !== audience),
    );

  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        saveMutation.mutate(false);
      }}
    >
      <h3 className="text-sm font-semibold">{editing ? "Edit notice" : "New notice"}</h3>
      {error ? <ErrorState description={error} title="Notice not saved" /> : null}

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1 text-sm" htmlFor="notice-scope">
          <span>Shown in</span>
          <select
            className={selectClassName}
            disabled={editing !== null || !canWriteOrganizationWide}
            id="notice-scope"
            onChange={(event) => setOrganizationWide(event.target.value === "all")}
            value={organizationWide ? "all" : "branch"}
          >
            <option value="branch">{editing && !editing.isOrganizationWide ? (editing.branch?.name ?? branchName) : branchName} only</option>
            <option value="all">All branches</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm" htmlFor="notice-type">
          <span>Type</span>
          <select
            className={selectClassName}
            id="notice-type"
            onChange={(event) => setType(event.target.value as NoticeType)}
            value={type}
          >
            {noticeTypes.map((item) => (
              <option key={item} value={item}>
                {typeLabels[item]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="space-y-1 text-sm">
        <legend>For</legend>
        <div className="flex flex-wrap gap-4 pt-1">
          {noticeAudiences.map((audience) => (
            <label className="flex items-center gap-2" htmlFor={`notice-audience-${audience}`} key={audience}>
              <input
                checked={audiences.includes(audience)}
                id={`notice-audience-${audience}`}
                onChange={(event) => toggleAudience(audience, event.target.checked)}
                type="checkbox"
              />
              {audienceLabels[audience]}
            </label>
          ))}
        </div>
        {audiences.length === 0 ? <span className="text-xs text-destructive">Choose at least one audience.</span> : null}
      </fieldset>

      <label className="block space-y-1 text-sm" htmlFor="notice-title">
        <span>Title</span>
        <Input
          id="notice-title"
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Half-yearly exam routine published"
          value={title}
        />
      </label>
      <label className="block space-y-1 text-sm" htmlFor="notice-body">
        <span>Notice</span>
        <textarea
          className="block min-h-36 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="notice-body"
          maxLength={10_000}
          onChange={(event) => setBody(event.target.value)}
          value={body}
        />
      </label>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1 text-sm" htmlFor="notice-publish-on">
          <span>Publish date (optional — empty means as soon as it is published)</span>
          <Input id="notice-publish-on" onChange={(event) => setPublishOn(event.target.value)} type="date" value={publishOn} />
        </label>
        <label className="block space-y-1 text-sm" htmlFor="notice-expires-on">
          <span>Last day shown (optional)</span>
          <Input id="notice-expires-on" onChange={(event) => setExpiresOn(event.target.value)} type="date" value={expiresOn} />
          {rangeInvalid ? <span className="text-xs text-destructive">The last day must be on or after the publish date.</span> : null}
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1 text-sm" htmlFor="notice-file">
          <span>
            {editing?.file ? "Replace file (optional)" : "Attachment (optional)"} — PDF, Word, PowerPoint, Excel or image, up to{" "}
            {formatSize(attachmentMaxBytes)}
          </span>
          <Input
            accept={attachmentAccept}
            className="h-10"
            id="notice-file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            type="file"
          />
          {fileTooLarge ? <span className="text-xs text-destructive">This file is larger than {formatSize(attachmentMaxBytes)}.</span> : null}
          {editing?.file && !file ? <span className="text-xs text-muted-foreground">Current: {editing.file.fileName}</span> : null}
        </label>
        <div className="space-y-2 pt-6 text-sm">
          <label className="flex items-center gap-2" htmlFor="notice-pinned">
            <input checked={isPinned} id="notice-pinned" onChange={(event) => setIsPinned(event.target.checked)} type="checkbox" />
            Pin to the top of the board
          </label>
          <label className="flex items-center gap-2" htmlFor="notice-urgent">
            <input checked={isUrgent} id="notice-urgent" onChange={(event) => setIsUrgent(event.target.checked)} type="checkbox" />
            Mark as urgent
          </label>
          {offerPublish ? (
            <label className="flex items-center gap-2" htmlFor="notice-sms">
              <input checked={sendSms} id="notice-sms" onChange={(event) => setSendSms(event.target.checked)} type="checkbox" />
              Also send SMS on publishing (parents through the main guardian, teachers and staff; only if the New notice SMS is on)
            </label>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {offerPublish ? (
          <Button disabled={!ready || saveMutation.isPending} onClick={() => saveMutation.mutate(true)} type="button">
            {saveMutation.isPending ? "Saving…" : "Save and publish"}
          </Button>
        ) : null}
        <Button disabled={!ready || saveMutation.isPending} type="submit" variant={offerPublish ? "outline" : "default"}>
          {saveMutation.isPending ? "Saving…" : editing && editing.status !== "DRAFT" ? "Save changes" : "Save draft"}
        </Button>
        <Button onClick={onClose} type="button" variant="outline">
          Close
        </Button>
      </div>
    </form>
  );
};

export { NoticeForm };
