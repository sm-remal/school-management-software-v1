"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { queryKeys } from "@/lib/client/query-keys";
import {
  actionLabels,
  annualLabels,
  type Choice,
  type ClassPlan,
  type RunInput,
  readyToRun,
  toText,
} from "../types/promotion.types";
import { previewClass, runClass, undoClass } from "./promotion-api";

type Props = Readonly<{
  accessToken: string;
  branchId: string;
  fromYearId: string;
  toYearId: string;
  plan: ClassPlan;
  classes: readonly Readonly<{ id: string; name: string }>[];
  requireCsrf: () => string;
  onChanged: () => Promise<unknown>;
  onClose: () => void;
}>;

// One class: choose the next class, decide for students without a result,
// see the new class, section and roll of everyone, then confirm or undo.
const ClassPromotionPanel = ({
  accessToken,
  branchId,
  fromYearId,
  toYearId,
  plan,
  classes,
  requireCsrf,
  onChanged,
  onClose,
}: Props) => {
  // "" = the class's own next class; "NONE" = the last class (graduate).
  const [target, setTarget] = useState("");
  const [promoteAllReason, setPromoteAllReason] = useState("");
  const [decisions, setDecisions] = useState<Record<string, Choice>>({});
  const [undoReason, setUndoReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const input: RunInput = {
    fromYearId,
    toYearId,
    classId: plan.class.id,
    ...(target === "" ? {} : { targetClassId: target === "NONE" ? null : target }),
    ...(promoteAllReason.trim().length >= 3 ? { promoteAllReason: promoteAllReason.trim() } : {}),
    decisions: Object.entries(decisions).map(([studentId, action]) => ({ studentId, action })),
  };
  const previewQuery = useQuery({
    queryKey: queryKeys.promotions.preview(branchId, JSON.stringify(input)),
    queryFn: () => previewClass(branchId, input, accessToken, requireCsrf()),
  });
  const current = previewQuery.data?.data ?? plan;

  const runMutation = useMutation({
    mutationFn: () => runClass(branchId, input, accessToken, requireCsrf()),
    onSuccess: async (result) => {
      setDecisions({});
      setPromoteAllReason("");
      setNotice(
        `${plan.class.name}: ${result.data.counts.done} student(s) now in next year (or graduated).`,
      );
      await onChanged();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The class could not be moved.")),
  });
  const undoMutation = useMutation({
    mutationFn: () =>
      undoClass(branchId, { fromYearId, toYearId, classId: plan.class.id, reason: undoReason.trim() }, accessToken, requireCsrf()),
    onSuccess: async () => {
      setUndoReason("");
      setNotice(`${plan.class.name}: the move was undone.`);
      await onChanged();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The move could not be undone.")),
  });

  const choose = (studentId: string, value: string) =>
    setDecisions((old) => {
      const next = { ...old };
      if (value === "") delete next[studentId];
      else next[studentId] = value as Choice;
      return next;
    });

  return (
    <div className="space-y-4 border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{plan.class.name}</h3>
          <p className="text-sm text-muted-foreground">
            {annualLabels[current.annual]} · next class: {current.target?.name ?? "none (last class: students graduate)"}
          </p>
        </div>
        <Button onClick={onClose} size="sm" type="button" variant="outline">
          Close
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field id="promotion-target" label="Next class">
          <select className={selectClassName} id="promotion-target" onChange={(event) => setTarget(event.target.value)} value={target}>
            <option value="">As set ({plan.target?.name ?? "last class"})</option>
            {classes
              .filter((entry) => entry.id !== plan.class.id)
              .map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            <option value="NONE">None: this is the last class (graduate)</option>
          </select>
        </Field>
        {current.annual === "NONE" ? (
          <Field id="promotion-all" label="Promote everyone without a result: reason">
            <Input
              id="promotion-all"
              maxLength={500}
              onChange={(event) => setPromoteAllReason(event.target.value)}
              placeholder="e.g. No annual exam in this class"
              value={promoteAllReason}
            />
          </Field>
        ) : null}
      </div>
      {current.annual === "DRAFT" ? (
        <p className="text-sm text-destructive">Publish the annual result of this class before moving it.</p>
      ) : null}

      {error ? <ErrorState description={error} title="Not saved" /> : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p> : null}
      {previewQuery.isFetching ? <LoadingState label="Updating the preview" /> : null}

      <div className="overflow-x-auto border border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Now</th>
              <th className="px-3 py-2">Student</th>
              <th className="px-3 py-2">Annual result</th>
              <th className="px-3 py-2">What happens</th>
              <th className="px-3 py-2">Next year</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {current.rows.map((row) => (
              <tr className={row.done ? "text-muted-foreground" : undefined} key={row.studentId}>
                <td className="px-3 py-2">
                  {row.from.sectionName ?? "—"}
                  {row.from.rollNumber ? `, roll ${row.from.rollNumber}` : ""}
                </td>
                <td className="px-3 py-2">
                  {row.name}
                  <span className="block text-xs text-muted-foreground">{row.studentNumber}</span>
                </td>
                <td className="px-3 py-2">
                  {row.result ? `${row.result.outcome.toLowerCase()}, GPA ${row.result.gpa.toFixed(2)}` : "—"}
                  {row.promotion === "PROMOTED_ON_APPROVAL" ? (
                    <span className="block text-xs">promoted on approval</span>
                  ) : null}
                </td>
                <td className="px-3 py-2">
                  {row.done ? (
                    <span>Done</span>
                  ) : (
                    <select
                      aria-label={`Decision for ${row.name}`}
                      className={`${selectClassName} h-8 w-44`}
                      onChange={(event) => choose(row.studentId, event.target.value)}
                      value={decisions[row.studentId] ?? ""}
                    >
                      <option value="">
                        {row.action ? `${actionLabels[row.action]} (${row.promotion ? "result" : "default"})` : "Choose…"}
                      </option>
                      {row.promotion ? null : <option value="PROMOTE">Promote</option>}
                      {row.promotion ? null : <option value="REPEAT">Repeat the class</option>}
                      <option value="SKIP">Skip (stay in last year)</option>
                    </select>
                  )}
                  {row.note ? <span className="block text-xs text-muted-foreground">{row.note}</span> : null}
                </td>
                <td className="px-3 py-2">{toText(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm">
          Promote {current.counts.promote}, repeat {current.counts.repeat}, graduate {current.counts.graduate}, skip{" "}
          {current.counts.skip}, to decide {current.counts.undecided}, done {current.counts.done}.
        </p>
        <Button disabled={!readyToRun(current) || runMutation.isPending} onClick={() => runMutation.mutate()} type="button">
          Confirm: move this class
        </Button>
      </div>

      {current.counts.done > 0 ? (
        <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <div className="min-w-64 flex-1">
            <Field id="promotion-undo" label="Undo this class's move (only while next year has no data): reason">
              <Input id="promotion-undo" maxLength={500} onChange={(event) => setUndoReason(event.target.value)} value={undoReason} />
            </Field>
          </div>
          <Button
            disabled={undoReason.trim().length < 3 || undoMutation.isPending}
            onClick={() => undoMutation.mutate()}
            type="button"
            variant="destructive"
          >
            Undo
          </Button>
        </div>
      ) : null}
    </div>
  );
};

export { ClassPromotionPanel };
