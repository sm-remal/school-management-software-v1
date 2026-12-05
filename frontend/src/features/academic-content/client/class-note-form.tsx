"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/shared/api-error";
import {
  allowedNoteClasses,
  allowedNoteSubjects,
  allowedSections,
  attachmentAccept,
  attachmentMaxBytes,
  type ClassNote,
  type ContentOptions,
  formatSize,
  isWebLink,
} from "../types/academic-content.types";
import { createClassNote, updateClassNote, uploadClassNoteFile } from "./academic-content-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

type ClassNoteFormProps = Readonly<{
  branchId: string;
  accessToken: string;
  options: ContentOptions;
  defaultYearId: string;
  editing: ClassNote | null;
  requireCsrf: () => string;
  onSaved: (message: string) => void;
  onClose: () => void;
}>;

const ClassNoteForm = ({
  branchId,
  accessToken,
  options,
  defaultYearId,
  editing,
  requireCsrf,
  onSaved,
  onClose,
}: ClassNoteFormProps) => {
  const [yearId, setYearId] = useState(editing?.academicYear?.id ?? defaultYearId);
  const [classId, setClassId] = useState(editing?.class?.id ?? "");
  const [sectionId, setSectionId] = useState(editing?.section?.id ?? "");
  const [subjectId, setSubjectId] = useState(editing?.subject?.id ?? "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [content, setContent] = useState(editing?.content ?? "");
  const [linkUrl, setLinkUrl] = useState(editing?.linkUrl ?? "");
  const [availableFrom, setAvailableFrom] = useState(editing?.availableFrom ?? "");
  const [availableTo, setAvailableTo] = useState(editing?.availableTo ?? "");
  const [isPublished, setIsPublished] = useState(editing?.isPublished ?? false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const classes = allowedNoteClasses(options, yearId);
  const sections = classId ? allowedSections(options, yearId, classId) : [];
  const subjects = sectionId ? allowedNoteSubjects(options, yearId, classId, sectionId) : [];
  const linkInvalid = linkUrl.trim() !== "" && !isWebLink(linkUrl);
  const rangeInvalid = availableFrom !== "" && availableTo !== "" && availableTo < availableFrom;
  const fileTooLarge = file !== null && file.size > attachmentMaxBytes;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const csrf = requireCsrf();
      const values = {
        title: title.trim(),
        content: content.trim() || null,
        linkUrl: linkUrl.trim() || null,
        availableFrom: availableFrom || null,
        availableTo: availableTo || null,
        isPublished,
      };
      const saved = editing
        ? await updateClassNote(branchId, editing.id, values, accessToken, csrf)
        : await createClassNote(branchId, { ...values, sectionId, subjectId }, accessToken, csrf);
      // The file goes up after the note exists (it needs a record to attach to).
      if (file) {
        try {
          await uploadClassNoteFile(branchId, saved.data.id, file, accessToken, csrf);
        } catch (uploadError) {
          const reason = uploadError instanceof ApiError ? uploadError.message : "the upload failed";
          return `Note saved, but the file was not attached: ${reason}. Use "Attach file" in the list to try again.`;
        }
      }
      return editing ? "Class note updated." : "Class note added.";
    },
    onSuccess: (message) => {
      setError(null);
      onSaved(message);
    },
    onError: (mutationError) =>
      setError(mutationError instanceof ApiError ? mutationError.message : "The class note could not be saved."),
  });

  if (!editing && classes.length === 0) {
    return (
      <p className="border border-border bg-muted/40 p-3 text-sm">
        You are not assigned to teach any section in this academic year, so you cannot add class notes. Ask an
        administrator to assign you (Academics → Teacher assignments).
      </p>
    );
  }

  const ready =
    title.trim().length >= 2 &&
    (editing !== null || (sectionId !== "" && subjectId !== "")) &&
    !linkInvalid &&
    !rangeInvalid &&
    !fileTooLarge;

  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        saveMutation.mutate();
      }}
    >
      <h3 className="text-sm font-semibold">{editing ? "Edit class note" : "New class note"}</h3>
      {error ? <ErrorState description={error} title="Class note not saved" /> : null}

      {editing ? (
        <p className="text-sm text-muted-foreground">
          {editing.class?.name} · Section {editing.section?.name} · {editing.subject?.name} ({editing.academicYear?.name})
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="block space-y-1 text-sm" htmlFor="note-year">
            <span>Academic year</span>
            <select
              className={selectClassName}
              id="note-year"
              onChange={(event) => {
                setYearId(event.target.value);
                setClassId("");
                setSectionId("");
                setSubjectId("");
              }}
              value={yearId}
            >
              {options.years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                  {year.isCurrent ? " (Current)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm" htmlFor="note-class">
            <span>Class</span>
            <select
              className={selectClassName}
              id="note-class"
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId("");
                setSubjectId("");
              }}
              value={classId}
            >
              <option value="">Choose a class</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm" htmlFor="note-section">
            <span>Section</span>
            <select
              className={selectClassName}
              disabled={classId === ""}
              id="note-section"
              onChange={(event) => {
                setSectionId(event.target.value);
                setSubjectId("");
              }}
              value={sectionId}
            >
              <option value="">{classId ? "Choose a section" : "Choose a class first"}</option>
              {sections.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm" htmlFor="note-subject">
            <span>Subject</span>
            <select
              className={selectClassName}
              disabled={sectionId === ""}
              id="note-subject"
              onChange={(event) => setSubjectId(event.target.value)}
              value={subjectId}
            >
              <option value="">{sectionId ? "Choose a subject" : "Choose a section first"}</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name} ({subject.code})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <label className="block space-y-1 text-sm" htmlFor="note-title">
        <span>Title</span>
        <Input
          id="note-title"
          maxLength={150}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Chapter 3: Algebra — practice problems"
          value={title}
        />
      </label>
      <label className="block space-y-1 text-sm" htmlFor="note-content">
        <span>Note (optional)</span>
        <textarea
          className="block min-h-28 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="note-content"
          maxLength={5000}
          onChange={(event) => setContent(event.target.value)}
          placeholder="What students should read or do"
          value={content}
        />
      </label>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block space-y-1 text-sm md:col-span-1" htmlFor="note-link">
          <span>Link (optional)</span>
          <Input
            aria-invalid={linkInvalid}
            id="note-link"
            maxLength={500}
            onChange={(event) => setLinkUrl(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            value={linkUrl}
          />
          {linkInvalid ? (
            <span className="text-xs text-destructive">Enter a full link starting with http:// or https://</span>
          ) : null}
        </label>
        <label className="block space-y-1 text-sm" htmlFor="note-from">
          <span>Available from (optional)</span>
          <Input className="h-10" id="note-from" onChange={(event) => setAvailableFrom(event.target.value)} type="date" value={availableFrom} />
        </label>
        <label className="block space-y-1 text-sm" htmlFor="note-to">
          <span>Available until (optional)</span>
          <Input
            aria-invalid={rangeInvalid}
            className="h-10"
            id="note-to"
            min={availableFrom || undefined}
            onChange={(event) => setAvailableTo(event.target.value)}
            type="date"
            value={availableTo}
          />
          {rangeInvalid ? <span className="text-xs text-destructive">Must be on or after the start date.</span> : null}
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1 text-sm" htmlFor="note-file">
          <span>
            {editing?.file ? "Replace file (optional)" : "File (optional)"} — PDF, Word, PowerPoint, Excel or image, up to{" "}
            {formatSize(attachmentMaxBytes)}
          </span>
          <Input
            accept={attachmentAccept}
            className="h-10"
            id="note-file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            type="file"
          />
          {fileTooLarge ? <span className="text-xs text-destructive">This file is larger than {formatSize(attachmentMaxBytes)}.</span> : null}
          {editing?.file && !file ? <span className="text-xs text-muted-foreground">Current: {editing.file.fileName}</span> : null}
        </label>
        <label className="flex items-center gap-2 pt-6 text-sm" htmlFor="note-published">
          <input checked={isPublished} id="note-published" onChange={(event) => setIsPublished(event.target.checked)} type="checkbox" />
          Published (drafts are visible to staff only)
        </label>
      </div>
      <div className="flex gap-2">
        <Button disabled={!ready || saveMutation.isPending} type="submit">
          {saveMutation.isPending ? "Saving…" : editing ? "Save changes" : "Add note"}
        </Button>
        <Button onClick={onClose} type="button" variant="outline">
          Close
        </Button>
      </div>
    </form>
  );
};

export { ClassNoteForm };
