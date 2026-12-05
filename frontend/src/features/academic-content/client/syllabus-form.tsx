"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/shared/api-error";
import {
  allowedClasses,
  allowedSubjects,
  attachmentAccept,
  attachmentMaxBytes,
  type ContentOptions,
  formatSize,
  type Syllabus,
} from "../types/academic-content.types";
import { createSyllabus, updateSyllabus, uploadSyllabusFile } from "./academic-content-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

type SyllabusFormProps = Readonly<{
  branchId: string;
  accessToken: string;
  options: ContentOptions;
  defaultYearId: string;
  editing: Syllabus | null;
  requireCsrf: () => string;
  onSaved: (message: string) => void;
  onClose: () => void;
}>;

const SyllabusForm = ({
  branchId,
  accessToken,
  options,
  defaultYearId,
  editing,
  requireCsrf,
  onSaved,
  onClose,
}: SyllabusFormProps) => {
  const [yearId, setYearId] = useState(editing?.academicYear.id ?? defaultYearId);
  const [classId, setClassId] = useState(editing?.class?.id ?? "");
  const [subjectId, setSubjectId] = useState(editing?.subject.id ?? "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [isPublished, setIsPublished] = useState(editing?.isPublished ?? false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const classes = allowedClasses(options, yearId);
  const subjects = classId ? allowedSubjects(options, yearId, classId) : [];
  const fileTooLarge = file !== null && file.size > attachmentMaxBytes;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const csrf = requireCsrf();
      const saved = editing
        ? await updateSyllabus(
            branchId,
            editing.id,
            { title: title.trim(), description: description.trim() || null, isPublished },
            accessToken,
            csrf,
          )
        : await createSyllabus(
            branchId,
            {
              academicYearId: yearId,
              classId,
              subjectId,
              title: title.trim(),
              description: description.trim() || null,
              isPublished,
            },
            accessToken,
            csrf,
          );
      // The file goes up after the syllabus exists (it needs a record to attach to).
      if (file) {
        try {
          await uploadSyllabusFile(branchId, saved.data.id, file, accessToken, csrf);
        } catch (uploadError) {
          const reason = uploadError instanceof ApiError ? uploadError.message : "the upload failed";
          return `Syllabus saved, but the file was not attached: ${reason}. Use "Attach file" in the list to try again.`;
        }
      }
      return editing ? "Syllabus updated." : "Syllabus added.";
    },
    onSuccess: (message) => {
      setError(null);
      onSaved(message);
    },
    onError: (mutationError) =>
      setError(mutationError instanceof ApiError ? mutationError.message : "The syllabus could not be saved."),
  });

  if (!editing && classes.length === 0) {
    return (
      <p className="border border-border bg-muted/40 p-3 text-sm">
        You are not assigned to teach any class in this academic year, so you cannot add a syllabus. Ask an
        administrator to assign you (Academics → Teacher assignments).
      </p>
    );
  }

  const ready = title.trim().length >= 2 && (editing !== null || (yearId && classId && subjectId)) && !fileTooLarge;

  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        saveMutation.mutate();
      }}
    >
      <h3 className="text-sm font-semibold">{editing ? "Edit syllabus" : "New syllabus"}</h3>
      {error ? <ErrorState description={error} title="Syllabus not saved" /> : null}
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block space-y-1 text-sm" htmlFor="syllabus-year">
          <span>Academic year</span>
          <select
            className={selectClassName}
            disabled={editing !== null}
            id="syllabus-year"
            onChange={(event) => {
              setYearId(event.target.value);
              setClassId("");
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
        <label className="block space-y-1 text-sm" htmlFor="syllabus-class">
          <span>Class</span>
          <select
            className={selectClassName}
            disabled={editing !== null}
            id="syllabus-class"
            onChange={(event) => {
              setClassId(event.target.value);
              setSubjectId("");
            }}
            value={classId}
          >
            {editing ? <option value={classId}>{editing.class?.name ?? "—"}</option> : <option value="">Choose a class</option>}
            {editing
              ? null
              : classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm" htmlFor="syllabus-subject">
          <span>Subject</span>
          <select
            className={selectClassName}
            disabled={editing !== null || classId === ""}
            id="syllabus-subject"
            onChange={(event) => setSubjectId(event.target.value)}
            value={subjectId}
          >
            {editing ? (
              <option value={subjectId}>{editing.subject.name}</option>
            ) : (
              <option value="">{classId ? "Choose a subject" : "Choose a class first"}</option>
            )}
            {editing
              ? null
              : subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name} ({subject.code})
                  </option>
                ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1 text-sm" htmlFor="syllabus-title">
        <span>Title</span>
        <Input
          id="syllabus-title"
          maxLength={150}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Mathematics syllabus — Annual 2026"
          value={title}
        />
      </label>
      <label className="block space-y-1 text-sm" htmlFor="syllabus-description">
        <span>Description (optional)</span>
        <textarea
          className="block min-h-24 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="syllabus-description"
          maxLength={2000}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Chapters, topics, or term-wise breakdown"
          value={description}
        />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1 text-sm" htmlFor="syllabus-file">
          <span>
            {editing?.file ? "Replace file (optional)" : "File (optional)"} — PDF, Word, PowerPoint, Excel or image, up to{" "}
            {formatSize(attachmentMaxBytes)}
          </span>
          <Input
            accept={attachmentAccept}
            className="h-10"
            id="syllabus-file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            type="file"
          />
          {fileTooLarge ? <span className="text-xs text-destructive">This file is larger than {formatSize(attachmentMaxBytes)}.</span> : null}
          {editing?.file && !file ? (
            <span className="text-xs text-muted-foreground">Current: {editing.file.fileName}</span>
          ) : null}
        </label>
        <label className="flex items-center gap-2 pt-6 text-sm" htmlFor="syllabus-published">
          <input
            checked={isPublished}
            id="syllabus-published"
            onChange={(event) => setIsPublished(event.target.checked)}
            type="checkbox"
          />
          Published (drafts are visible to staff only)
        </label>
      </div>
      <div className="flex gap-2">
        <Button disabled={!ready || saveMutation.isPending} type="submit">
          {saveMutation.isPending ? "Saving…" : editing ? "Save changes" : "Add syllabus"}
        </Button>
        <Button onClick={onClose} type="button" variant="outline">
          Close
        </Button>
      </div>
    </form>
  );
};

export { SyllabusForm };
