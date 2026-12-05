"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { cellKey, changedEntries, type Draft, draftFrom, type FeeList, taka } from "../types/fee.types";
import { deleteFeeRate, getFeeList, getRateHistory, setFeeRates } from "./fee-api";
import { type FeePanelProps, Field, feeMessage } from "./fee-shared";

// The fee list (Phase 8 step 1): one amount per class and fee head, the same
// for every branch. The boxes show the amounts in effect on the chosen date;
// saving sets the changed amounts from that date. Earlier amounts stay as
// history.

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const ClassHistory = ({
  accessToken,
  className,
  can,
  onClose,
  requireCsrf,
}: FeePanelProps & Readonly<{ className: string; onClose: () => void }>) => {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const historyQuery = useQuery({
    queryKey: queryKeys.fees.history(className),
    queryFn: () => getRateHistory(className, accessToken),
  });
  const deleteMutation = useMutation({
    mutationFn: (rateId: string) => deleteFeeRate(rateId, accessToken, requireCsrf()),
    onSuccess: async () => {
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.fees.all() });
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The rate could not be deleted.")),
  });

  return (
    <div className="space-y-3 border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">Fee history — {className}</p>
        <Button onClick={onClose} size="sm" type="button" variant="outline">
          Close
        </Button>
      </div>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {historyQuery.isPending ? <LoadingState label="Loading history" /> : null}
      {historyQuery.isError ? (
        <ErrorState description={feeMessage(historyQuery.error, "Please try again.")} title="History could not be loaded" />
      ) : null}
      {historyQuery.data && historyQuery.data.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No rates yet.</p>
      ) : null}
      {historyQuery.data && historyQuery.data.data.length > 0 ? (
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-2 py-1">From</th>
              <th className="px-2 py-1">Fee head</th>
              <th className="px-2 py-1 text-right">Amount</th>
              <th className="px-2 py-1">Set by</th>
              <th className="px-2 py-1" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {historyQuery.data.data.map((entry) => (
              <tr key={entry.id}>
                <td className="px-2 py-1">{entry.effectiveFrom}</td>
                <td className="px-2 py-1">{entry.headName}</td>
                <td className="px-2 py-1 text-right">{taka(entry.amount)}</td>
                <td className="px-2 py-1 text-muted-foreground">
                  {entry.createdByName ?? "—"}, {entry.updatedAt.slice(0, 10)}
                </td>
                <td className="px-2 py-1 text-right">
                  {can("fees.deactivate") ? (
                    <ConfirmActionButton
                      disabled={deleteMutation.isPending}
                      onConfirm={() => deleteMutation.mutate(entry.id)}
                      size="sm"
                      type="button"
                      variant="destructive"
                    >
                      Delete
                    </ConfirmActionButton>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
};

const FeeListPanel = (props: FeePanelProps) => {
  const { accessToken, requireCsrf, can } = props;
  const queryClient = useQueryClient();
  const [date, setDate] = useState(dhakaToday);
  const [draft, setDraft] = useState<{ date: string; values: Draft } | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

  const listQuery = useQuery({
    enabled: validDate,
    queryKey: queryKeys.fees.list(date),
    queryFn: () => getFeeList(date, accessToken),
  });

  const saveMutation = useMutation({
    mutationFn: (input: { list: FeeList; values: Draft }) => {
      const result = changedEntries(input.list, input.values);
      if (result.problem !== null) throw new Error(result.problem);
      return setFeeRates(input.list.date, result.entries, accessToken, requireCsrf());
    },
    onSuccess: async (response) => {
      setDraft(null);
      setError(null);
      setNotice(
        response.data.saved === 0
          ? "Nothing changed."
          : `${response.data.saved} amount(s) saved from ${response.data.list.date}.`,
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.fees.all() });
    },
    onError: (mutationError) =>
      setError(
        mutationError instanceof ApiError
          ? feeMessage(mutationError, "The fee list could not be saved.")
          : mutationError.message,
      ),
  });

  const renderList = (list: FeeList) => {
    const values = draft?.date === list.date ? draft.values : draftFrom(list);
    const pending = changedEntries(list, values);
    const changedCount = pending.entries?.length ?? 0;
    const editable = can("fees.update");
    if (list.heads.length === 0) {
      return <EmptyState description="Add fee heads on the Fee heads tab first." title="No fee heads" />;
    }
    if (list.classes.length === 0) {
      return <EmptyState description="Add classes in Academics → Classes first." title="No classes" />;
    }
    return (
      <div className="space-y-3">
        {list.unmatched.length > 0 ? (
          <p className="border border-border bg-amber-50 p-3 text-sm text-amber-900">
            These class names have rates but no branch has an active class with that name:{" "}
            {list.unmatched.map((entry) => `${entry.className} (${entry.rates})`).join(", ")}. A renamed class needs its
            rates entered again.
          </p>
        ) : null}
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Class</th>
                {list.heads.map((head) => (
                  <th className="px-3 py-2" key={head.id}>
                    {head.name}
                    <span className="block font-normal normal-case">
                      {head.frequency === "MONTHLY" ? "monthly" : "one time"}
                      {head.status === "ACTIVE" ? "" : " · inactive"}
                    </span>
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Per month</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.classes.map((row) => (
                <tr key={row.classKey}>
                  <td className="px-3 py-2">
                    <button
                      className="font-medium underline-offset-2 hover:underline"
                      onClick={() => setHistoryOf(row.className)}
                      type="button"
                    >
                      {row.className}
                    </button>
                    <span className="block text-xs text-muted-foreground">{row.branches.join(", ")}</span>
                  </td>
                  {list.heads.map((head, index) => {
                    const key = cellKey(row.classKey, head.id);
                    const cell = row.cells[index] ?? null;
                    const value = values[key] ?? "";
                    const changed = value.trim() !== (cell ? String(cell.amount) : "");
                    return (
                      <td className="px-3 py-2" key={head.id}>
                        {editable && head.status === "ACTIVE" ? (
                          <Input
                            aria-label={`${head.name} for ${row.className}`}
                            className={`w-28 ${changed ? "border-amber-500 bg-amber-50" : ""}`}
                            inputMode="decimal"
                            onChange={(event) =>
                              setDraft({ date: list.date, values: { ...values, [key]: event.target.value } })
                            }
                            placeholder="Amount"
                            value={value}
                          />
                        ) : (
                          <span>{cell ? taka(cell.amount) : "—"}</span>
                        )}
                        {cell ? (
                          <span className="block text-xs text-muted-foreground">from {cell.effectiveFrom}</span>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right font-medium">{taka(row.monthlyTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pending.problem ? <p className="text-sm text-destructive">{pending.problem}</p> : null}
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={saveMutation.isPending || changedCount === 0 || pending.problem !== null}
              onClick={() => {
                setNotice(null);
                saveMutation.mutate({ list, values });
              }}
              type="button"
            >
              Save {changedCount > 0 ? `${changedCount} change(s)` : "changes"} from {list.date}
            </Button>
            <Button disabled={draft === null} onClick={() => setDraft(null)} type="button" variant="outline">
              Undo changes
            </Button>
            {changedCount === 0 && pending.problem === null ? (
              <span className="text-sm text-muted-foreground">
                Type the amounts in the boxes; the Save button turns on when something changes.
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        One fee list for all branches: a class name here covers that class in every branch. The boxes show the amounts in
        effect on the date below. Saving sets the changed amounts from that date; earlier amounts stay in the class history
        (click a class).
      </p>
      <div className="max-w-xs">
        <Field id="fee-list-date" label="Amounts in effect on / save from">
          <Input
            id="fee-list-date"
            onChange={(event) => {
              setDate(event.target.value);
              setNotice(null);
              setError(null);
            }}
            type="date"
            value={date}
          />
        </Field>
      </div>
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {historyOf ? <ClassHistory {...props} className={historyOf} onClose={() => setHistoryOf(null)} /> : null}
      {!validDate ? <p className="text-sm text-destructive">Choose a date.</p> : null}
      {validDate && listQuery.isPending ? <LoadingState label="Loading fee list" /> : null}
      {listQuery.isError ? (
        <ErrorState description={feeMessage(listQuery.error, "Please try again.")} title="Fee list could not be loaded" />
      ) : null}
      {listQuery.data ? renderList(listQuery.data.data) : null}
    </div>
  );
};

export { FeeListPanel };
