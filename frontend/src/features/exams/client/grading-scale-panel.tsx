"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { type GradeBand, type GradeBandInput, type GradingScale, scalePeriodLabel } from "../types/exam.types";
import { createGradingScale, deleteGradingScale, listGradingScales, updateGradingScale } from "./exam-api";
import { Field, messageOf } from "./exam-shared";

// Grading scales (Phase 7.5). Organization-wide and versioned: a version is in
// effect from its start date until the next version starts. The server checks
// every rule; the checks here only catch typing mistakes early.

type BandRow = { grade: string; minPercent: string; gradePoint: string };

const rowsFrom = (bands: readonly GradeBand[]): BandRow[] =>
  bands.map((band) => ({
    grade: band.grade,
    minPercent: String(band.minPercent),
    gradePoint: band.gradePoint.toFixed(2),
  }));

const twoDecimals = /^\d+(?:\.\d{1,2})?$/;

// The bands to send, or the first problem found.
const parseRows = (
  rows: readonly BandRow[],
): Readonly<{ bands: GradeBandInput[]; problem: null }> | Readonly<{ bands: null; problem: string }> => {
  if (rows.length < 2) return { bands: null, problem: "A scale needs at least two grades." };
  const bands: GradeBandInput[] = [];
  for (const [index, row] of rows.entries()) {
    const line = `Row ${index + 1}`;
    const grade = row.grade.trim();
    if (!grade || grade.length > 5) return { bands: null, problem: `${line}: the grade needs 1 to 5 characters.` };
    if (!twoDecimals.test(row.minPercent.trim()) || Number(row.minPercent) > 100) {
      return { bands: null, problem: `${line}: the start percentage must be 0 to 100.` };
    }
    if (!twoDecimals.test(row.gradePoint.trim()) || Number(row.gradePoint) > 10) {
      return { bands: null, problem: `${line}: the grade point must be 0 to 10.` };
    }
    bands.push({ grade, minPercent: Number(row.minPercent), gradePoint: Number(row.gradePoint) });
  }
  if (new Set(bands.map((band) => band.grade.toUpperCase())).size !== bands.length) {
    return { bands: null, problem: "Each grade may appear only once." };
  }
  if (!bands.some((band) => band.minPercent === 0)) {
    return { bands: null, problem: "The lowest grade must start at 0%." };
  }
  return { bands, problem: null };
};

const problemMessage = (error: unknown, fallback: string): string => {
  if (error instanceof ApiError && error.code === "GLOBAL_BRANCH_SCOPE_REQUIRED") {
    return "Only a user with organization-wide access can change the grading scale.";
  }
  return messageOf(error, fallback);
};

type Editing = Readonly<{ mode: "create" } | { mode: "edit"; scale: GradingScale }>;

type PanelProps = Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}>;

const GradingScalePanel = ({ accessToken, requireCsrf, canCreate, canUpdate, canDelete }: PanelProps) => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [name, setName] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [rows, setRows] = useState<BandRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const scalesQuery = useQuery({
    queryKey: queryKeys.exams.gradingScales(),
    queryFn: () => listGradingScales(accessToken),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.exams.gradingScales() });

  const close = () => {
    setEditing(null);
    setError(null);
  };

  const saveMutation = useMutation({
    mutationFn: async (bands: GradeBandInput[]) => {
      if (editing?.mode === "edit") {
        return updateGradingScale(
          editing.scale.id,
          { name: name.trim(), ...(editing.scale.inUse ? {} : { bands }) },
          accessToken,
          requireCsrf(),
        );
      }
      return createGradingScale({ name: name.trim(), effectiveFrom, bands }, accessToken, requireCsrf());
    },
    onSuccess: async () => {
      await refresh();
      close();
    },
    onError: (mutationError) => setError(problemMessage(mutationError, "The grading scale could not be saved.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (scale: GradingScale) => deleteGradingScale(scale.id, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(problemMessage(mutationError, "The version could not be deleted.")),
  });

  if (scalesQuery.isPending) return <LoadingState label="Loading grading scales" />;
  if (scalesQuery.isError) {
    return (
      <ErrorState description={messageOf(scalesQuery.error, "Please try again.")} title="Grading scales could not be loaded" />
    );
  }
  const scales = scalesQuery.data.data;
  const latest = scales[0];

  const openCreate = () => {
    setEditing({ mode: "create" });
    setName(latest?.name ?? "Bangladesh board scale");
    setEffectiveFrom("");
    setRows(latest ? rowsFrom(latest.bands) : []);
    setError(null);
  };
  const openEdit = (scale: GradingScale) => {
    setEditing({ mode: "edit", scale });
    setName(scale.name);
    setRows(rowsFrom(scale.bands));
    setError(null);
  };
  const setRow = (index: number, field: keyof BandRow, value: string) =>
    setRows((current) => current.map((row, at) => (at === index ? { ...row, [field]: value } : row)));

  const bandsLocked = editing?.mode === "edit" && editing.scale.inUse;
  const parsed = parseRows(rows);
  const formProblem =
    name.trim().length === 0
      ? "Give the scale a name."
      : editing?.mode === "create" && !effectiveFrom
        ? "Choose the date this version starts."
        : bandsLocked
          ? null
          : parsed.problem;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-sm text-muted-foreground">
          One grading scale is used by every branch. A version is in effect from its start date until the next version
          starts. Once results use a version, its grades are fixed; add a new version to change them.
        </p>
        {canCreate && !editing ? (
          <Button onClick={openCreate} type="button">
            Add new version
          </Button>
        ) : null}
      </div>

      {error ? <ErrorState description={error} title="Grading scale change failed" /> : null}

      {editing ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (formProblem) return;
            saveMutation.mutate(parsed.bands ?? []);
          }}
        >
          <h3 className="font-semibold">{editing.mode === "create" ? "New grading scale version" : "Edit version"}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="grading-name" label="Name">
              <Input id="grading-name" onChange={(event) => setName(event.target.value)} value={name} />
            </Field>
            {editing.mode === "create" ? (
              <Field id="grading-from" label="Starts on">
                <Input
                  id="grading-from"
                  onChange={(event) => setEffectiveFrom(event.target.value)}
                  type="date"
                  value={effectiveFrom}
                />
              </Field>
            ) : (
              <p className="self-end text-sm text-muted-foreground">In effect: {scalePeriodLabel(editing.scale)}</p>
            )}
          </div>

          {bandsLocked ? (
            <p className="text-sm text-muted-foreground">Results use this version, so only its name can change.</p>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-xs font-medium uppercase text-muted-foreground">
                <span>Grade</span>
                <span>From marks %</span>
                <span>Grade point</span>
                <span className="sr-only">Remove</span>
              </div>
              {rows.map((row, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and are edited in place
                <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2" key={index}>
                  <Input
                    aria-label={`Grade ${index + 1}`}
                    onChange={(event) => setRow(index, "grade", event.target.value)}
                    value={row.grade}
                  />
                  <Input
                    aria-label={`Start percentage ${index + 1}`}
                    inputMode="decimal"
                    onChange={(event) => setRow(index, "minPercent", event.target.value)}
                    value={row.minPercent}
                  />
                  <Input
                    aria-label={`Grade point ${index + 1}`}
                    inputMode="decimal"
                    onChange={(event) => setRow(index, "gradePoint", event.target.value)}
                    value={row.gradePoint}
                  />
                  <Button
                    onClick={() => setRows((current) => current.filter((_, at) => at !== index))}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Button
                onClick={() => setRows((current) => [...current, { grade: "", minPercent: "", gradePoint: "" }])}
                size="sm"
                type="button"
                variant="outline"
              >
                Add grade
              </Button>
              <p className="text-sm text-muted-foreground">
                Each grade runs from its start percentage up to the next grade. The lowest grade starts at 0% and is
                the fail grade with 0 points.
              </p>
            </div>
          )}

          {formProblem ? <p className="text-sm text-destructive">{formProblem}</p> : null}
          <div className="flex gap-2">
            <Button disabled={formProblem !== null || saveMutation.isPending} type="submit">
              {saveMutation.isPending ? "Saving…" : "Save"}
            </Button>
            <Button onClick={close} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {scales.length === 0 ? (
        <EmptyState description="Add the first grading scale version." title="No grading scale" />
      ) : null}

      {scales.map((scale, index) => (
        <div className="space-y-3 border border-border bg-card p-5" key={scale.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold">
                {scale.name}
                {scale.isCurrent ? (
                  <span className="ml-2 bg-green-100 px-2 py-0.5 text-xs text-green-800">Current</span>
                ) : null}
                {scale.inUse ? (
                  <span className="ml-2 bg-muted px-2 py-0.5 text-xs">Used by results</span>
                ) : null}
              </p>
              <p className="text-sm text-muted-foreground">In effect: {scalePeriodLabel(scale)}</p>
            </div>
            <div className="flex gap-2">
              {canUpdate && !editing ? (
                <Button onClick={() => openEdit(scale)} size="sm" type="button" variant="outline">
                  Edit
                </Button>
              ) : null}
              {canDelete && index === 0 && scales.length > 1 && !scale.inUse ? (
                <ConfirmActionButton
                  disabled={deleteMutation.isPending}
                  onConfirm={() => deleteMutation.mutate(scale)}
                  size="sm"
                  type="button"
                  variant="destructive"
                >
                  Delete
                </ConfirmActionButton>
              ) : null}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Grade</th>
                  <th className="px-3 py-2">Marks %</th>
                  <th className="px-3 py-2">Grade point</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {scale.bands.map((band) => (
                  <tr key={band.grade}>
                    <td className="px-3 py-2 font-medium">{band.grade}</td>
                    <td className="px-3 py-2">
                      {band.minPercent} – {band.maxPercent}
                    </td>
                    <td className="px-3 py-2">{band.gradePoint.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
};

export { GradingScalePanel, parseRows, rowsFrom };
