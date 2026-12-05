"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { methodLabels } from "@/features/fee-payments/types/fee-payment.types";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import {
  type AdvanceDetail,
  instalmentLabels,
  monthLabel,
  type PaymentMethod,
  statusLabels,
} from "../types/salary-advance.types";
import { cancelAdvance, getAdvance, postponeInstalment, repayAdvance } from "./salary-advance-api";

// One advance (Payroll step 3): its instalments, and postponing one, paying
// back the rest at once, or cancelling a wrong entry.

type Action =
  | Readonly<{ kind: "postpone"; month: string }>
  | Readonly<{ kind: "repay" }>
  | Readonly<{ kind: "cancel" }>;

const AdvanceDetailPanel = ({
  accessToken,
  requireCsrf,
  can,
  branchId,
  advanceId,
  today,
  onClose,
}: Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  can: (code: string) => boolean;
  branchId: string;
  advanceId: string;
  today: string;
  onClose: () => void;
}>) => {
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [repay, setRepay] = useState<{ repaidOn: string; method: PaymentMethod; reference: string }>({
    repaidOn: today,
    method: "CASH",
    reference: "",
  });
  const [error, setError] = useState<string | null>(null);

  const advanceQuery = useQuery({
    queryKey: queryKeys.salaryAdvances.detail(branchId, advanceId),
    queryFn: () => getAdvance(branchId, advanceId, accessToken),
  });

  const actionMutation = useMutation({
    mutationFn: (current: Action) => {
      if (current.kind === "postpone") {
        return postponeInstalment(branchId, advanceId, { month: current.month, reason }, accessToken, requireCsrf());
      }
      if (current.kind === "repay") {
        return repayAdvance(
          branchId,
          advanceId,
          { repaidOn: repay.repaidOn, method: repay.method, reference: repay.reference.trim() || null, note: reason.trim() || null },
          accessToken,
          requireCsrf(),
        );
      }
      return cancelAdvance(branchId, advanceId, reason, accessToken, requireCsrf());
    },
    onSuccess: async () => {
      setError(null);
      setAction(null);
      setReason("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.salaryAdvances.all(branchId) });
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "Not done.")),
  });

  const open = (next: Action) => {
    setError(null);
    setReason("");
    setAction(next);
  };

  const renderAction = (advance: AdvanceDetail) => {
    if (!action) return null;
    const reasonNeeded = action.kind !== "repay";
    const ready = !reasonNeeded || reason.trim().length >= 3;
    const title =
      action.kind === "postpone"
        ? `Postpone the ${monthLabel(action.month)} instalment (it and the later ones move a month)`
        : action.kind === "repay"
          ? `Take back the rest at once: ${taka(advance.left)} taka`
          : `Cancel ${advance.advanceNo} (a wrong entry)`;
    return (
      <form
        className="space-y-3 border border-border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) actionMutation.mutate(action);
        }}
      >
        <p className="font-medium">{title}</p>
        {action.kind === "repay" ? (
          <div className="grid gap-4 md:grid-cols-3">
            <Field id="repay-on" label="Paid back on">
              <Input
                id="repay-on"
                onChange={(event) => setRepay({ ...repay, repaidOn: event.target.value })}
                type="date"
                value={repay.repaidOn}
              />
            </Field>
            <Field id="repay-method" label="Paid by">
              <select
                className={selectClassName}
                id="repay-method"
                onChange={(event) => setRepay({ ...repay, method: event.target.value as PaymentMethod })}
                value={repay.method}
              >
                {(Object.keys(methodLabels) as PaymentMethod[]).map((method) => (
                  <option key={method} value={method}>
                    {methodLabels[method]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="repay-reference" label="Reference (optional)">
              <Input
                id="repay-reference"
                maxLength={100}
                onChange={(event) => setRepay({ ...repay, reference: event.target.value })}
                value={repay.reference}
              />
            </Field>
          </div>
        ) : null}
        <Field id="advance-action-reason" label={reasonNeeded ? "Reason" : "Note (optional)"}>
          <Input
            id="advance-action-reason"
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            value={reason}
          />
        </Field>
        <div className="flex gap-2">
          <Button
            disabled={!ready || actionMutation.isPending}
            type="submit"
            variant={action.kind === "cancel" ? "destructive" : "default"}
          >
            Confirm
          </Button>
          <Button onClick={() => setAction(null)} type="button" variant="outline">
            Back
          </Button>
        </div>
      </form>
    );
  };

  const renderAdvance = (advance: AdvanceDetail) => {
    const editable = can("payroll.update") && advance.status === "ACTIVE";
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-lg font-medium">
              {advance.advanceNo} · {advance.employee.fullName}{" "}
              <span className="text-sm font-normal text-muted-foreground">({advance.employee.employeeNo})</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {taka(advance.amount)} taka given on {advance.givenOn} by {methodLabels[advance.method]}
              {advance.reference ? ` (${advance.reference})` : ""} · {statusLabels[advance.status]}
            </p>
            <p className="text-sm">Reason: {advance.reason}</p>
            <p className="text-sm">
              Recovered {taka(advance.recovered)} · left {taka(advance.left)}
            </p>
            {advance.repaid ? (
              <p className="text-sm text-muted-foreground">
                The rest, {taka(advance.repaid.amount)} taka, paid back on {advance.repaid.on} by{" "}
                {methodLabels[advance.repaid.method]}
                {advance.repaid.reference ? ` (${advance.repaid.reference})` : ""}
                {advance.repaid.byName ? `, taken by ${advance.repaid.byName}` : ""}.
              </p>
            ) : null}
            {advance.cancelled ? (
              <p className="text-sm text-muted-foreground">
                Cancelled on {advance.cancelled.at.slice(0, 10)}
                {advance.cancelled.byName ? ` by ${advance.cancelled.byName}` : ""}: {advance.cancelled.reason}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {editable && !action ? (
              <>
                <Button onClick={() => open({ kind: "repay" })} size="sm" type="button">
                  Paid back at once
                </Button>
                {advance.recovered === 0 ? (
                  <Button onClick={() => open({ kind: "cancel" })} size="sm" type="button" variant="destructive">
                    Cancel advance
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button onClick={onClose} size="sm" type="button" variant="outline">
              Close
            </Button>
          </div>
        </div>
        {error ? <ErrorState description={error} title="Not done" /> : null}
        {renderAction(advance)}
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Month</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2">State</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {advance.instalments.map((instalment) => (
                <tr key={instalment.instalmentNo}>
                  <td className="px-3 py-2">{instalment.instalmentNo}</td>
                  <td className="px-3 py-2">{monthLabel(instalment.month)}</td>
                  <td className="px-3 py-2 text-right">{taka(instalment.amount)}</td>
                  <td className="px-3 py-2">
                    {advance.status === "CANCELLED" ? "Cancelled" : instalmentLabels[instalment.status]}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {editable && !action && instalment.status === "PENDING" ? (
                      <Button
                        onClick={() => open({ kind: "postpone", month: instalment.month })}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Postpone
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          The monthly payroll deducts each pending instalment in its month.
          {advance.createdByName ? ` Given by ${advance.createdByName}.` : ""}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-4 border border-border bg-card/50 p-4">
      {advanceQuery.isPending ? <LoadingState label="Loading advance" /> : null}
      {advanceQuery.isError ? (
        <ErrorState description={salaryMessage(advanceQuery.error, "Please try again.")} title="Advance could not be loaded" />
      ) : null}
      {advanceQuery.data ? renderAdvance(advanceQuery.data.data) : null}
    </div>
  );
};

export { AdvanceDetailPanel };
