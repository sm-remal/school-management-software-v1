"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import {
  canEditExam,
  dateRangeLabel,
  defaultPassMarks,
  type Exam,
  type ExamSubject,
  type ExamSubjectInput,
  marksLabel,
  roleLabels,
  statusLabels,
  statusStyles,
  timeLabel,
} from "../types/exam.types";
import {
  addAllExamSubjects,
  addExamSubject,
  listExamSubjects,
  removeExamSubject,
  updateExamSubject,
} from "./exam-api";
import { Field, messageOf, type PanelSession, selectClassName } from "./exam-shared";

type FormState = {
  subjectId: string;
  cq: string;
  mcq: string;
  pass: string;
  passTouched: boolean;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
};

const whole = (value: string): number | null =>
  value.trim() !== "" && Number.isInteger(Number(value)) ? Number(value) : null;

const fullOf = (form: FormState): number => (whole(form.cq) ?? 0) + (whole(form.mcq) ?? 0);

// Keeps pass marks at 33% of full marks until the user types their own.
const withMarks = (form: FormState, changes: Partial<FormState>): FormState => {
  const next = { ...form, ...changes };
  return next.passTouched ? next : { ...next, pass: String(defaultPassMarks(fullOf(next))) };
};

const formFrom = (subject: ExamSubject | null): FormState =>
  subject
    ? {
        subjectId: subject.subjectId,
        cq: String(subject.cqFullMarks ?? 100),
        mcq: subject.mcqFullMarks ? String(subject.mcqFullMarks) : "",
        pass: String(subject.passMarks ?? defaultPassMarks(subject.fullMarks ?? 100)),
        passTouched: true,
        examDate: subject.examDate ?? "",
        startTime: subject.startTime ?? "",
        endTime: subject.endTime ?? "",
        room: subject.room ?? "",
      }
    : {
        subjectId: "",
        cq: "100",
        mcq: "",
        pass: "33",
        passTouched: false,
        examDate: "",
        startTime: "",
        endTime: "",
        room: "",
      };

const problemOf = (form: FormState, needsSubject: boolean): string | null => {
  const cq = whole(form.cq);
  const mcq = form.mcq.trim() === "" ? 0 : whole(form.mcq);
  const pass = whole(form.pass);
  if (needsSubject && !form.subjectId) return "Choose a subject.";
  if (cq === null || cq < 1) return "CQ marks must be a whole number of at least 1.";
  if (mcq === null || mcq < 0) return "MCQ marks must be a whole number, or empty.";
  if (pass === null || pass < 0 || pass > cq + mcq) return `Pass marks must be from 0 to ${cq + mcq}.`;
  if (!form.startTime !== !form.endTime) return "Give both the start and the end time, or neither.";
  if (form.startTime && form.endTime && form.startTime >= form.endTime) return "The end time must be after the start time.";
  return null;
};

const toInput = (form: FormState): ExamSubjectInput => ({
  cqFullMarks: Number(form.cq),
  mcqFullMarks: form.mcq.trim() && Number(form.mcq) > 0 ? Number(form.mcq) : null,
  passMarks: Number(form.pass),
  examDate: form.examDate || null,
  startTime: form.startTime || null,
  endTime: form.endTime || null,
  room: form.room.trim() || null,
});

// Sends only what changed, so a room or date change still works after marks
// have been entered (the server then locks the marks split).
const changesFrom = (before: ExamSubject, form: FormState): Partial<ExamSubjectInput> => {
  const after = toInput(form);
  const changes: { -readonly [Key in keyof ExamSubjectInput]?: ExamSubjectInput[Key] } = {};
  if (after.cqFullMarks !== before.cqFullMarks) changes.cqFullMarks = after.cqFullMarks;
  if (after.mcqFullMarks !== before.mcqFullMarks) changes.mcqFullMarks = after.mcqFullMarks;
  if (after.passMarks !== before.passMarks) changes.passMarks = after.passMarks;
  if (after.examDate !== before.examDate) changes.examDate = after.examDate;
  if (after.startTime !== before.startTime || after.endTime !== before.endTime) {
    changes.startTime = after.startTime;
    changes.endTime = after.endTime;
  }
  if (after.room !== before.room) changes.room = after.room;
  return changes;
};

type SubjectFormProps = Readonly<{
  title: string;
  form: FormState;
  setForm: (form: FormState) => void;
  choices?: readonly Readonly<{ subjectId: string; name: string; code: string }>[];
  saving: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  examDates: Readonly<{ startDate: string | null; endDate: string | null }>;
}>;

const SubjectForm = ({ title, form, setForm, choices, saving, onSubmit, onCancel, examDates }: SubjectFormProps) => {
  const problem = problemOf(form, choices !== undefined);
  return (
    <form
      className="space-y-4 border border-border bg-card p-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem) onSubmit();
      }}
    >
      <h3 className="font-heading text-base font-semibold">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {choices ? (
          <Field id="exam-subject" label="Subject">
            <select
              className={selectClassName}
              id="exam-subject"
              onChange={(event) => setForm({ ...form, subjectId: event.target.value })}
              value={form.subjectId}
            >
              <option value="">Choose a subject</option>
              {choices.map((item) => (
                <option key={item.subjectId} value={item.subjectId}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field id="exam-subject-cq" label="CQ marks">
          <Input id="exam-subject-cq" min="1" onChange={(event) => setForm(withMarks(form, { cq: event.target.value }))} type="number" value={form.cq} />
        </Field>
        <Field id="exam-subject-mcq" label="MCQ marks (empty if none)">
          <Input id="exam-subject-mcq" min="0" onChange={(event) => setForm(withMarks(form, { mcq: event.target.value }))} type="number" value={form.mcq} />
        </Field>
        <Field id="exam-subject-pass" label={`Pass marks (of ${fullOf(form)})`}>
          <Input
            id="exam-subject-pass"
            min="0"
            onChange={(event) => setForm({ ...form, pass: event.target.value, passTouched: true })}
            type="number"
            value={form.pass}
          />
        </Field>
        <Field id="exam-subject-date" label="Exam date">
          <Input
            id="exam-subject-date"
            max={examDates.endDate ?? undefined}
            min={examDates.startDate ?? undefined}
            onChange={(event) => setForm({ ...form, examDate: event.target.value })}
            type="date"
            value={form.examDate}
          />
        </Field>
        <Field id="exam-subject-start" label="Start time">
          <Input id="exam-subject-start" onChange={(event) => setForm({ ...form, startTime: event.target.value })} type="time" value={form.startTime} />
        </Field>
        <Field id="exam-subject-end" label="End time">
          <Input id="exam-subject-end" onChange={(event) => setForm({ ...form, endTime: event.target.value })} type="time" value={form.endTime} />
        </Field>
        <Field id="exam-subject-room" label="Room (optional)">
          <Input id="exam-subject-room" maxLength={50} onChange={(event) => setForm({ ...form, room: event.target.value })} value={form.room} />
        </Field>
      </div>
      {problem ? <p className="text-sm text-muted-foreground">{problem}</p> : null}
      <div className="flex gap-2">
        <Button disabled={problem !== null || saving} type="submit">
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button onClick={onCancel} type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </form>
  );
};

// Subjects, marks split and routine of one exam (Phase 7.2).
const ExamSubjectPanel = ({ session, exam, onBack }: Readonly<{ session: PanelSession; exam: Exam; onBack: () => void }>) => {
  const { branchId, accessToken, requireCsrf, canUpdate } = session;
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ExamSubject | "new" | "all" | null>(null);
  const [form, setForm] = useState<FormState>(formFrom(null));
  const [error, setError] = useState<string | null>(null);

  const subjectsQuery = useQuery({
    queryKey: queryKeys.exams.subjects(branchId, exam.id),
    queryFn: () => listExamSubjects(branchId, exam.id, accessToken),
  });

  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.exams.root(branchId) });
    setError(null);
    setEditing(null);
  };
  const fail = (fallback: string) => (mutationError: unknown) => setError(messageOf(mutationError, fallback));

  const saveMutation = useMutation({
    mutationFn: async () => {
      const csrf = requireCsrf();
      if (editing === "all") {
        const input = toInput(form);
        return addAllExamSubjects(
          branchId,
          exam.id,
          { cqFullMarks: input.cqFullMarks, mcqFullMarks: input.mcqFullMarks, passMarks: input.passMarks },
          accessToken,
          csrf,
        );
      }
      if (editing === "new") {
        return addExamSubject(branchId, exam.id, { ...toInput(form), subjectId: form.subjectId }, accessToken, csrf);
      }
      if (editing) {
        const changes = changesFrom(editing, form);
        if (Object.keys(changes).length === 0) return null;
        return updateExamSubject(branchId, exam.id, editing.id, changes, accessToken, csrf);
      }
      return null;
    },
    onSuccess: done,
    onError: fail("The exam subject could not be saved."),
  });
  const removeMutation = useMutation({
    mutationFn: (subject: ExamSubject) => removeExamSubject(branchId, exam.id, subject.id, accessToken, requireCsrf()),
    onSuccess: done,
    onError: fail("The exam subject could not be removed."),
  });

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <Button onClick={onBack} size="sm" type="button" variant="outline">
          ← Back to exams
        </Button>
        <h2 className="font-heading text-lg font-semibold">
          {exam.name} — {exam.class.name}
        </h2>
        <p className="text-sm text-muted-foreground">
          <span className={`mr-2 px-2 py-0.5 text-xs ${statusStyles[exam.status]}`}>{statusLabels[exam.status]}</span>
          {dateRangeLabel(exam.startDate, exam.endDate)}
          {exam.semester ? ` · ${exam.semester.name}` : ""}
        </p>
      </div>
    </div>
  );

  if (subjectsQuery.isPending) {
    return (
      <div className="space-y-4">
        {header}
        <LoadingState label="Loading exam subjects" />
      </div>
    );
  }
  if (subjectsQuery.isError) {
    return (
      <div className="space-y-4">
        {header}
        <ErrorState description={messageOf(subjectsQuery.error, "Please try again.")} title="Exam subjects could not be loaded" />
      </div>
    );
  }

  const { subjects, notAdded } = subjectsQuery.data.data;
  const editable = canUpdate && canEditExam(exam.status);
  const open = (target: ExamSubject | "new" | "all") => {
    setError(null);
    setEditing(target);
    setForm(formFrom(target === "new" || target === "all" ? null : target));
  };

  return (
    <div className="space-y-4">
      {header}

      {editable ? (
        <div className="flex flex-wrap gap-2">
          {notAdded.length > 0 && exam.status === "DRAFT" ? (
            <Button onClick={() => open("all")} type="button">
              Add all class subjects ({notAdded.length})
            </Button>
          ) : null}
          {notAdded.length > 0 ? (
            <Button onClick={() => open("new")} type="button" variant="outline">
              Add one subject
            </Button>
          ) : null}
        </div>
      ) : null}

      {error ? <ErrorState description={error} title="Exam subject change failed" /> : null}

      {editing === "all" ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!problemOf(form, false)) saveMutation.mutate();
          }}
        >
          <h3 className="font-heading text-base font-semibold">Add all class subjects</h3>
          <p className="text-sm text-muted-foreground">
            Adds {notAdded.map((item) => item.name).join(", ")} with the same marks. Set each date and time afterwards,
            and change the marks of any subject that differs.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="exam-all-cq" label="CQ marks">
              <Input id="exam-all-cq" min="1" onChange={(event) => setForm(withMarks(form, { cq: event.target.value }))} type="number" value={form.cq} />
            </Field>
            <Field id="exam-all-mcq" label="MCQ marks (empty if none)">
              <Input id="exam-all-mcq" min="0" onChange={(event) => setForm(withMarks(form, { mcq: event.target.value }))} type="number" value={form.mcq} />
            </Field>
            <Field id="exam-all-pass" label={`Pass marks (of ${fullOf(form)})`}>
              <Input id="exam-all-pass" min="0" onChange={(event) => setForm({ ...form, pass: event.target.value, passTouched: true })} type="number" value={form.pass} />
            </Field>
          </div>
          {problemOf(form, false) ? <p className="text-sm text-muted-foreground">{problemOf(form, false)}</p> : null}
          <div className="flex gap-2">
            <Button disabled={problemOf(form, false) !== null || saveMutation.isPending} type="submit">
              {saveMutation.isPending ? "Adding…" : "Add subjects"}
            </Button>
            <Button onClick={() => setEditing(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : editing ? (
        <SubjectForm
          choices={editing === "new" ? notAdded : undefined}
          examDates={{ startDate: exam.startDate, endDate: exam.endDate }}
          form={form}
          onCancel={() => setEditing(null)}
          onSubmit={() => saveMutation.mutate()}
          saving={saveMutation.isPending}
          setForm={setForm}
          title={editing === "new" ? "Add a subject" : `Edit ${editing.subject.name}`}
        />
      ) : null}

      {subjects.length === 0 ? (
        <EmptyState
          description={
            notAdded.length === 0
              ? "No subjects are assigned to this class for the year. Assign them under Class subject assignments first."
              : "Add the subjects of this exam, then set the date and time of each."
          }
          title="No exam subjects yet"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Marks</th>
                <th className="px-4 py-3">Pass</th>
                <th className="px-4 py-3">Room</th>
                {editable ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {subjects.map((subject) => (
                <tr key={subject.id}>
                  <td className="px-4 py-3">{subject.examDate ?? <span className="text-amber-700">Not set</span>}</td>
                  <td className="px-4 py-3">{timeLabel(subject.startTime, subject.endTime)}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium">{subject.subject.name}</span>{" "}
                    <span className="text-xs text-muted-foreground">
                      {subject.subject.code}
                      {subject.role && subject.role !== "COMPULSORY" ? ` · ${roleLabels[subject.role]}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3">{marksLabel(subject.cqFullMarks, subject.mcqFullMarks)}</td>
                  <td className="px-4 py-3">{subject.passMarks ?? "—"}</td>
                  <td className="px-4 py-3">{subject.room ?? "—"}</td>
                  {editable ? (
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button onClick={() => open(subject)} size="sm" type="button" variant="outline">
                          Edit
                        </Button>
                        <ConfirmActionButton
                          disabled={removeMutation.isPending}
                          onConfirm={() => removeMutation.mutate(subject)}
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Remove
                        </ConfirmActionButton>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {exam.status === "DRAFT" && subjects.some((subject) => !subject.examDate) ? (
        <p className="text-sm text-muted-foreground">Every subject needs a date before the exam can be scheduled.</p>
      ) : null}
    </div>
  );
};

export { changesFrom, ExamSubjectPanel, formFrom, problemOf };
