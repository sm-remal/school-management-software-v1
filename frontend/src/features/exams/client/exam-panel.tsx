"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SchoolClass } from "@/features/classes/types/class.types";
import { queryKeys } from "@/lib/client/query-keys";
import {
  canDeleteExam,
  canEditExam,
  dateRangeLabel,
  type Exam,
  type ManualExamStatus,
  statusActions,
  statusLabels,
  statusStyles,
} from "../types/exam.types";
import {
  changeExamStatus,
  createExams,
  deleteExam,
  listExams,
  listExamTypes,
  listSemesters,
  updateExam,
} from "./exam-api";
import { Field, messageOf, type PanelSession, selectClassName } from "./exam-shared";
import { ExamSubjectPanel } from "./exam-subject-panel";

type FormState = {
  name: string;
  examTypeId: string;
  semesterId: string;
  classIds: string[];
  startDate: string;
  endDate: string;
};

const emptyForm: FormState = { name: "", examTypeId: "", semesterId: "", classIds: [], startDate: "", endDate: "" };

const ExamPanel = ({ session, classes }: Readonly<{ session: PanelSession; classes: readonly SchoolClass[] }>) => {
  const { branchId, academicYearId, accessToken, requireCsrf, canCreate, canUpdate, canDelete } = session;
  const queryClient = useQueryClient();
  const [semesterFilter, setSemesterFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [editing, setEditing] = useState<Exam | "new" | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const filters = { academicYearId, semesterId: semesterFilter, classId: classFilter };
  const examsQuery = useQuery({
    queryKey: queryKeys.exams.list(branchId, filters),
    queryFn: () => listExams(branchId, filters, accessToken),
  });
  const semestersQuery = useQuery({
    queryKey: queryKeys.exams.semesters(branchId, academicYearId),
    queryFn: () => listSemesters(branchId, academicYearId, accessToken),
  });
  const typesQuery = useQuery({
    queryKey: queryKeys.exams.types(branchId),
    queryFn: () => listExamTypes(branchId, accessToken),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.exams.root(branchId) });
  const fail = (fallback: string) => (mutationError: unknown) => {
    setMessage(null);
    setError(messageOf(mutationError, fallback));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const common = {
        name: form.name.trim(),
        examTypeId: form.examTypeId,
        semesterId: form.semesterId || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
      };
      if (editing && editing !== "new") {
        await updateExam(branchId, editing.id, common, accessToken, requireCsrf());
        return `${common.name} was updated.`;
      }
      const created = await createExams(
        branchId,
        { ...common, academicYearId, classIds: form.classIds },
        accessToken,
        requireCsrf(),
      );
      const count = created.data.length;
      return `${common.name} was created for ${count} ${count === 1 ? "class" : "classes"}.`;
    },
    onSuccess: async (text) => {
      await refresh();
      setError(null);
      setMessage(text);
      setEditing(null);
    },
    onError: fail("The exam could not be saved."),
  });
  const statusMutation = useMutation({
    mutationFn: ({ exam, to }: { exam: Exam; to: ManualExamStatus }) =>
      changeExamStatus(branchId, exam.id, to, accessToken, requireCsrf()),
    onSuccess: async (result) => {
      await refresh();
      setError(null);
      setMessage(`${result.data.name} (${result.data.class.name}) is now ${statusLabels[result.data.status].toLowerCase()}.`);
    },
    onError: fail("The exam status could not be changed."),
  });
  const deleteMutation = useMutation({
    mutationFn: (exam: Exam) => deleteExam(branchId, exam.id, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
      setMessage("The exam was deleted.");
    },
    onError: fail("The exam could not be deleted."),
  });

  if (examsQuery.isPending || semestersQuery.isPending || typesQuery.isPending) {
    return <LoadingState label="Loading exams" />;
  }
  const loadError = examsQuery.error ?? semestersQuery.error ?? typesQuery.error;
  if (loadError) {
    return <ErrorState description={messageOf(loadError, "Please try again.")} title="Exams could not be loaded" />;
  }
  const exams = examsQuery.data?.data ?? [];
  const semesters = semestersQuery.data?.data ?? [];
  const types = typesQuery.data?.data ?? [];
  const activeTypes = types.filter((type) => type.status === "ACTIVE");
  const activeClasses = classes.filter((item) => item.status === "ACTIVE");

  // Subjects and routine of one exam. The exam is read from the list so status
  // changes show up after a refresh.
  const viewing = viewingId ? exams.find((exam) => exam.id === viewingId) : undefined;
  if (viewing) {
    return <ExamSubjectPanel exam={viewing} onBack={() => setViewingId(null)} session={session} />;
  }

  const openForm = (exam: Exam | "new") => {
    setError(null);
    setMessage(null);
    setEditing(exam);
    setForm(
      exam === "new"
        ? { ...emptyForm, semesterId: semesterFilter, classIds: classFilter ? [classFilter] : [] }
        : {
            name: exam.name,
            examTypeId: exam.examTypeId,
            semesterId: exam.semesterId ?? "",
            classIds: [exam.classId],
            startDate: exam.startDate ?? "",
            endDate: exam.endDate ?? "",
          },
    );
  };

  const toggleClass = (classId: string) =>
    setForm({
      ...form,
      classIds: form.classIds.includes(classId)
        ? form.classIds.filter((id) => id !== classId)
        : [...form.classIds, classId],
    });

  const isNew = editing === "new";
  const formValid =
    form.name.trim().length > 0 &&
    form.examTypeId !== "" &&
    (!isNew || form.classIds.length > 0) &&
    (!form.startDate || !form.endDate || form.startDate <= form.endDate);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="exam-filter-semester" label="Semester">
          <select
            className={selectClassName}
            id="exam-filter-semester"
            onChange={(event) => setSemesterFilter(event.target.value)}
            value={semesterFilter}
          >
            <option value="">All semesters</option>
            {semesters.map((semester) => (
              <option key={semester.id} value={semester.id}>
                {semester.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="exam-filter-class" label="Class">
          <select
            className={selectClassName}
            id="exam-filter-class"
            onChange={(event) => setClassFilter(event.target.value)}
            value={classFilter}
          >
            <option value="">All classes</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        {canCreate ? (
          <div className="flex items-end">
            <Button onClick={() => openForm("new")} type="button">
              Create exam
            </Button>
          </div>
        ) : null}
      </div>

      {message ? (
        <p className="border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800" role="status">
          {message}
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Exam change failed" /> : null}

      {editing ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (formValid) saveMutation.mutate();
          }}
        >
          <h3 className="font-heading text-base font-semibold">
            {isNew ? "Create exam" : `Edit ${editing.name} (${editing.class.name})`}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field id="exam-name" label="Exam name">
              <Input
                id="exam-name"
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="1st Tutorial"
                value={form.name}
              />
            </Field>
            <Field id="exam-type" label="Exam type">
              <select
                className={selectClassName}
                id="exam-type"
                onChange={(event) => setForm({ ...form, examTypeId: event.target.value })}
                value={form.examTypeId}
              >
                <option value="">Choose a type</option>
                {activeTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="exam-semester" label="Semester">
              <select
                className={selectClassName}
                id="exam-semester"
                onChange={(event) => setForm({ ...form, semesterId: event.target.value })}
                value={form.semesterId}
              >
                <option value="">No semester (whole year, e.g. Annual)</option>
                {semesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="exam-start" label="Start date">
              <Input
                id="exam-start"
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                type="date"
                value={form.startDate}
              />
            </Field>
            <Field id="exam-end" label="End date">
              <Input
                id="exam-end"
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
                type="date"
                value={form.endDate}
              />
            </Field>
          </div>

          {isNew ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Classes (one exam is created for each class, all sections included)</legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() =>
                    setForm({
                      ...form,
                      classIds:
                        form.classIds.length === activeClasses.length ? [] : activeClasses.map((item) => item.id),
                    })
                  }
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {form.classIds.length === activeClasses.length ? "Clear all" : "Select all"}
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {activeClasses.map((item) => (
                  <label className="flex items-center gap-2 text-sm" htmlFor={`exam-class-${item.id}`} key={item.id}>
                    <input
                      checked={form.classIds.includes(item.id)}
                      id={`exam-class-${item.id}`}
                      onChange={() => toggleClass(item.id)}
                      type="checkbox"
                    />
                    {item.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <p className="text-sm text-muted-foreground">
            Dates can be left empty while the exam is a draft. They are needed to schedule it.
          </p>
          <div className="flex gap-2">
            <Button disabled={!formValid || saveMutation.isPending} type="submit">
              {saveMutation.isPending ? "Saving…" : isNew ? "Create" : "Save changes"}
            </Button>
            <Button onClick={() => setEditing(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {exams.length === 0 ? (
        <EmptyState
          description="Create an exam such as 1st Tutorial for one or more classes."
          title="No exams found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Exam</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Semester</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Subjects</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {exams.map((exam) => (
                <tr key={exam.id}>
                  <td className="px-4 py-3 font-medium">{exam.name}</td>
                  <td className="px-4 py-3">{exam.class.name}</td>
                  <td className="px-4 py-3">{exam.semester?.name ?? "Whole year"}</td>
                  <td className="px-4 py-3">{exam.examType.name}</td>
                  <td className="px-4 py-3">{exam.subjectCount}</td>
                  <td className="px-4 py-3">{dateRangeLabel(exam.startDate, exam.endDate)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 text-xs ${statusStyles[exam.status]}`}>{statusLabels[exam.status]}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        onClick={() => {
                          setMessage(null);
                          setError(null);
                          setEditing(null);
                          setViewingId(exam.id);
                        }}
                        size="sm"
                        type="button"
                      >
                        Subjects &amp; routine
                      </Button>
                      {canUpdate && canEditExam(exam.status) ? (
                        <Button onClick={() => openForm(exam)} size="sm" type="button" variant="outline">
                          Edit
                        </Button>
                      ) : null}
                      {canUpdate
                        ? statusActions(exam.status).map((action) => (
                            <Button
                              disabled={statusMutation.isPending}
                              key={action.to}
                              onClick={() => statusMutation.mutate({ exam, to: action.to })}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {action.label}
                            </Button>
                          ))
                        : null}
                      {canDelete && canDeleteExam(exam.status) ? (
                        <ConfirmActionButton
                          disabled={deleteMutation.isPending}
                          onConfirm={() => deleteMutation.mutate(exam)}
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Delete
                        </ConfirmActionButton>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export { ExamPanel };
