"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  changedValues,
  draftFrom,
  kindLabel,
  type PayScaleDetail as Detail,
  taka,
  type ValueDraft,
  valueText,
} from "../types/salary-setup.types";
import { deleteSalaryValue, getPayScale, setPayScaleValues } from "./salary-setup-api";
import { Field, type SalaryPanelProps, salaryMessage } from "./salary-setup-shared";

// One pay scale (Payroll step 1). The boxes show the values in effect on the
// chosen date; saving sets the changed values from that date. Earlier values
// stay in the history.

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const PayScaleDetail = ({
  accessToken,
  requireCsrf,
  can,
  structureId,
  onClose,
}: SalaryPanelProps & Readonly<{ structureId: string; onClose: () => void }>) => {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(dhakaToday);
  const [draft, setDraft] = useState<{ date: string; values: ValueDraft } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

  const detailQuery = useQuery({
    enabled: validDate,
    queryKey: queryKeys.salarySetup.payScale(structureId, date),
    queryFn: () => getPayScale(structureId, date, accessToken),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.salarySetup.all() });

  const saveMutation = useMutation({
    mutationFn: (input: { detail: Detail; values: ValueDraft }) => {
      const result = changedValues(input.detail, input.values);
      if (result.problem !== null) throw new Error(result.problem);
      return setPayScaleValues(structureId, input.detail.date, result.entries, accessToken, requireCsrf());
    },
    onSuccess: async (response) => {
      setDraft(null);
      setError(null);
      setNotice(
        response.data.saved === 0
          ? "Nothing changed."
          : `${response.data.saved} value(s) saved from ${response.data.detail.date}.`,
      );
      await refresh();
    },
    onError: (mutationError) =>
      setError(
        mutationError instanceof ApiError
          ? salaryMessage(mutationError, "The values could not be saved.")
          : mutationError.message,
      ),
  });
  const deleteMutation = useMutation({
    mutationFn: (valueId: string) => deleteSalaryValue(valueId, accessToken, requireCsrf()),
    onSuccess: async () => {
      setError(null);
      setDraft(null);
      await refresh();
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The value could not be deleted.")),
  });

  const renderDetail = (detail: Detail) => {
    const values = draft?.date === detail.date ? draft.values : draftFrom(detail);
    const pending = changedValues(detail, values);
    const changedCount = pending.entries?.length ?? 0;
    const editable = can("payroll.update") && detail.payScale.status === "ACTIVE";
    if (detail.lines.length === 0) {
      return <EmptyState description="Add salary components on the Components tab first." title="No components" />;
    }
    return (
      <div className="space-y-4">
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Component</th>
                <th className="px-3 py-2">Kind</th>
                <th className="px-3 py-2">Value</th>
                <th className="px-3 py-2 text-right">Taka on {detail.date}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {detail.lines.map((line) => {
                const { component, cell } = line;
                const active = component.status === "ACTIVE";
                const text = values[component.id] ?? "";
                const changed = text.trim() !== (cell ? String(cell.value) : "");
                return (
                  <tr className={active ? undefined : "text-muted-foreground"} key={component.id}>
                    <td className="px-3 py-2 font-medium">
                      {component.name}
                      {active ? null : <span className="block text-xs font-normal">inactive, not counted</span>}
                    </td>
                    <td className="px-3 py-2">{kindLabel(component)}</td>
                    <td className="px-3 py-2">
                      {editable && active ? (
                        <div className="flex items-center gap-1">
                          <Input
                            aria-label={`${component.name} value`}
                            className={`w-28 ${changed ? "border-amber-500 bg-amber-50" : ""}`}
                            inputMode="decimal"
                            onChange={(event) =>
                              setDraft({ date: detail.date, values: { ...values, [component.id]: event.target.value } })
                            }
                            placeholder={component.calculation === "FIXED" ? "Taka" : "Percent"}
                            value={text}
                          />
                          <span className="text-muted-foreground">
                            {component.calculation === "FIXED" ? "taka" : "%"}
                          </span>
                        </div>
                      ) : (
                        <span>{cell ? valueText(component, cell.value) : "—"}</span>
                      )}
                      {cell ? <span className="block text-xs text-muted-foreground">from {cell.effectiveFrom}</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {component.isAddition ? "" : "− "}
                      {taka(line.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-border font-medium">
              <tr>
                <td className="px-3 py-2" colSpan={3}>
                  Total additions (gross)
                </td>
                <td className="px-3 py-2 text-right">{taka(detail.totals.additions)}</td>
              </tr>
              <tr>
                <td className="px-3 py-2" colSpan={3}>
                  Total deductions
                </td>
                <td className="px-3 py-2 text-right">− {taka(detail.totals.deductions)}</td>
              </tr>
              <tr>
                <td className="px-3 py-2" colSpan={3}>
                  Net salary
                </td>
                <td className="px-3 py-2 text-right">{taka(detail.totals.net)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          A percent of basic is rounded to whole taka. Absence and late deductions and advances come later, in the
          monthly payroll.
        </p>
        {pending.problem ? <p className="text-sm text-destructive">{pending.problem}</p> : null}
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={saveMutation.isPending || changedCount === 0 || pending.problem !== null}
              onClick={() => {
                setNotice(null);
                saveMutation.mutate({ detail, values });
              }}
              type="button"
            >
              Save {changedCount > 0 ? `${changedCount} change(s)` : "changes"} from {detail.date}
            </Button>
            <Button disabled={draft === null} onClick={() => setDraft(null)} type="button" variant="outline">
              Undo changes
            </Button>
          </div>
        ) : null}
        {detail.payScale.status === "ACTIVE" ? null : (
          <p className="text-sm text-muted-foreground">This pay scale is inactive. Make it active to set values.</p>
        )}

        <div className="space-y-2">
          <p className="font-medium">History</p>
          {detail.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No values yet.</p>
          ) : (
            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">From</th>
                    <th className="px-3 py-2">Component</th>
                    <th className="px-3 py-2 text-right">Value</th>
                    <th className="px-3 py-2">Set by</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detail.history.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-3 py-2">{entry.effectiveFrom}</td>
                      <td className="px-3 py-2">{entry.componentName}</td>
                      <td className="px-3 py-2 text-right">
                        {entry.calculation === "FIXED" ? taka(entry.value) : `${entry.value}%`}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {entry.createdByName ?? "—"}, {entry.updatedAt.slice(0, 10)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {can("payroll.deactivate") ? (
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
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 border border-border bg-card/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-medium">{detailQuery.data?.data.payScale.name ?? "Pay scale"}</p>
        <Button onClick={onClose} size="sm" type="button" variant="outline">
          Close
        </Button>
      </div>
      <div className="max-w-xs">
        <Field id="pay-scale-date" label="Values in effect on / save from">
          <Input
            id="pay-scale-date"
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
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {!validDate ? <p className="text-sm text-destructive">Choose a date.</p> : null}
      {validDate && detailQuery.isPending ? <LoadingState label="Loading pay scale" /> : null}
      {detailQuery.isError ? (
        <ErrorState
          description={salaryMessage(detailQuery.error, "Please try again.")}
          title="Pay scale could not be loaded"
        />
      ) : null}
      {detailQuery.data ? renderDetail(detailQuery.data.data) : null}
    </div>
  );
};

export { PayScaleDetail };
