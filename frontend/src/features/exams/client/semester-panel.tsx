"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { dateRangeLabel, nextSemesterSequence, type Semester } from "../types/exam.types";
import { addStandardSemesters, createSemester, deleteSemester, listSemesters, updateSemester } from "./exam-api";
import { Field, messageOf, type PanelSession } from "./exam-shared";

type FormState = { name: string; sequence: string; startDate: string; endDate: string };

const SemesterPanel = ({ session }: Readonly<{ session: PanelSession }>) => {
  const { branchId, academicYearId, accessToken, requireCsrf, canCreate, canUpdate, canDelete } = session;
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Semester | "new" | null>(null);
  const [form, setForm] = useState<FormState>({ name: "", sequence: "", startDate: "", endDate: "" });
  const [error, setError] = useState<string | null>(null);

  const semestersQuery = useQuery({
    queryKey: queryKeys.exams.semesters(branchId, academicYearId),
    queryFn: () => listSemesters(branchId, academicYearId, accessToken),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.exams.root(branchId) });
  const done = async () => {
    await refresh();
    setError(null);
    setEditing(null);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const input = {
        name: form.name.trim(),
        sequence: Number(form.sequence),
        startDate: form.startDate || null,
        endDate: form.endDate || null,
      };
      return editing && editing !== "new"
        ? updateSemester(branchId, editing.id, input, accessToken, requireCsrf())
        : createSemester(branchId, { ...input, academicYearId }, accessToken, requireCsrf());
    },
    onSuccess: done,
    onError: (mutationError) => setError(messageOf(mutationError, "The semester could not be saved.")),
  });
  const standardMutation = useMutation({
    mutationFn: () => addStandardSemesters(branchId, academicYearId, accessToken, requireCsrf()),
    onSuccess: done,
    onError: (mutationError) => setError(messageOf(mutationError, "The semesters could not be added.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (semester: Semester) => deleteSemester(branchId, semester.id, accessToken, requireCsrf()),
    onSuccess: done,
    onError: (mutationError) => setError(messageOf(mutationError, "The semester could not be deleted.")),
  });

  if (semestersQuery.isPending) return <LoadingState label="Loading semesters" />;
  if (semestersQuery.isError) {
    return (
      <ErrorState description={messageOf(semestersQuery.error, "Please try again.")} title="Semesters could not be loaded" />
    );
  }
  const semesters = semestersQuery.data.data;

  const openForm = (semester: Semester | "new") => {
    setError(null);
    setEditing(semester);
    setForm(
      semester === "new"
        ? { name: "", sequence: String(nextSemesterSequence(semesters)), startDate: "", endDate: "" }
        : {
            name: semester.name,
            sequence: String(semester.sequence),
            startDate: semester.startDate ?? "",
            endDate: semester.endDate ?? "",
          },
    );
  };

  const formValid =
    form.name.trim().length > 0 &&
    Number.isInteger(Number(form.sequence)) &&
    Number(form.sequence) >= 1 &&
    Number(form.sequence) <= 12 &&
    (!form.startDate || !form.endDate || form.startDate <= form.endDate);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Semesters group the exams of a year, for example 1st Semester → 1st Tutorial, Semester Final.
        </p>
        {canCreate ? (
          <div className="flex gap-2">
            {semesters.length < 3 ? (
              <Button
                disabled={standardMutation.isPending}
                onClick={() => standardMutation.mutate()}
                type="button"
                variant="outline"
              >
                {standardMutation.isPending ? "Adding…" : "Add 1st, 2nd and Final Semester"}
              </Button>
            ) : null}
            <Button onClick={() => openForm("new")} type="button">
              Add semester
            </Button>
          </div>
        ) : null}
      </div>

      {error ? <ErrorState description={error} title="Semester change failed" /> : null}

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
            {editing === "new" ? "Add semester" : `Edit ${editing.name}`}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field id="semester-sequence" label="Order (1 = first)">
              <Input
                id="semester-sequence"
                max="12"
                min="1"
                onChange={(event) => setForm({ ...form, sequence: event.target.value })}
                type="number"
                value={form.sequence}
              />
            </Field>
            <Field id="semester-name" label="Name">
              <Input
                id="semester-name"
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="1st Semester"
                value={form.name}
              />
            </Field>
            <Field id="semester-start" label="Start date (optional)">
              <Input
                id="semester-start"
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                type="date"
                value={form.startDate}
              />
            </Field>
            <Field id="semester-end" label="End date (optional)">
              <Input
                id="semester-end"
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
                type="date"
                value={form.endDate}
              />
            </Field>
          </div>
          {!formValid ? (
            <p className="text-sm text-muted-foreground">
              Enter a name and an order from 1 to 12. The end date cannot be before the start date.
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button disabled={!formValid || saveMutation.isPending} type="submit">
              {saveMutation.isPending ? "Saving…" : "Save"}
            </Button>
            <Button onClick={() => setEditing(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {semesters.length === 0 ? (
        <EmptyState
          description="Add the semesters of this academic year before creating semester exams."
          title="No semesters yet"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Semester</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Exams</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {semesters.map((semester) => (
                <tr key={semester.id}>
                  <td className="px-4 py-3">{semester.sequence}</td>
                  <td className="px-4 py-3 font-medium">{semester.name}</td>
                  <td className="px-4 py-3">{dateRangeLabel(semester.startDate, semester.endDate)}</td>
                  <td className="px-4 py-3">{semester.examCount}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button onClick={() => openForm(semester)} size="sm" type="button" variant="outline">
                          Edit
                        </Button>
                      ) : null}
                      {canDelete && semester.examCount === 0 ? (
                        <ConfirmActionButton
                          disabled={deleteMutation.isPending}
                          onConfirm={() => deleteMutation.mutate(semester)}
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

export { SemesterPanel };
