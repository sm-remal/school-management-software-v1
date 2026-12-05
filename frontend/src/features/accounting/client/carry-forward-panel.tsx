"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { type FiscalYear, natureLabels, taka } from "../types/accounting.types";
import { carryForward, listAccounts, previewCarryForward } from "./accounting-api";
import { type AccountingPanelProps, accountingMessage } from "./accounting-shared";

// Carry forward (step 9a): a closed year's closing balances become the next
// year's opening balances; the year's surplus goes to a fund ledger. The
// page first shows what will be written.

type Props = AccountingPanelProps &
  Readonly<{ year: FiscalYear; onClose: () => void; onDone: (message: string) => void }>;

const CarryForwardPanel = ({ accessToken, branchId, requireCsrf, can, year, onClose, onDone }: Props) => {
  const queryClient = useQueryClient();
  const [surplusAccountId, setSurplusAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const previewQuery = useQuery({
    queryKey: queryKeys.accounting.carryForward(branchId, year.id, surplusAccountId),
    queryFn: () => previewCarryForward(branchId, year.id, surplusAccountId, accessToken),
  });
  const accountsQuery = useQuery({
    queryKey: queryKeys.accounting.accounts(branchId),
    queryFn: () => listAccounts(branchId, accessToken),
  });
  const runMutation = useMutation({
    mutationFn: () => carryForward(branchId, year.id, surplusAccountId, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounting.all(branchId) });
      onDone(
        `${response.data.saved} opening balances of ${response.data.balances.fiscalYear.name} were set from ${year.name}.`,
      );
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The balances could not be carried forward.")),
  });

  const fundLedgers = (accountsQuery.data?.data ?? []).filter(
    (account) => !account.isGroup && account.nature === "EQUITY",
  );
  const plan = previewQuery.data?.data;

  return (
    <div className="space-y-4 border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">Carry forward the balances of {year.name}</p>
        <Button onClick={onClose} size="sm" type="button" variant="outline">
          Close
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        The closing balances of asset, liability and fund ledgers become the opening balances of the next year. Income
        and expense ledgers start the new year at zero; the year&apos;s surplus or deficit is added to a fund ledger.
      </p>
      {previewQuery.isPending ? <LoadingState label="Working out the balances" /> : null}
      {previewQuery.isError ? (
        <ErrorState description={accountingMessage(previewQuery.error, "Please try again.")} title="Not ready" />
      ) : null}
      {plan ? (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="text-sm">
              <p className="text-muted-foreground">Into</p>
              <p className="font-medium">
                {plan.target.name} ({plan.target.startDate} to {plan.target.endDate})
                {plan.target.id === null ? " · will be added" : ""}
              </p>
            </div>
            <div className="text-sm">
              <p className="text-muted-foreground">{plan.surplus >= 0 ? "Surplus" : "Deficit"} of {year.name}</p>
              <p className="font-medium">৳{taka(Math.abs(plan.surplus))}</p>
            </div>
            <Field id="carry-surplus" label="Surplus goes to">
              <select
                className={selectClassName}
                id="carry-surplus"
                onChange={(event) => setSurplusAccountId(event.target.value)}
                value={surplusAccountId || plan.surplusAccount?.id || ""}
              >
                {plan.surplusAccount ? null : <option value="">Choose a fund ledger</option>}
                {fundLedgers.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.code} {account.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {plan.problems.length > 0 ? (
            <ErrorState description={plan.problems.join(" ")} title="Not yet" />
          ) : null}
          {plan.warnings.map((warning) => (
            <p className="text-sm text-amber-700" key={warning}>
              {warning}
            </p>
          ))}

          {plan.lines.length > 0 ? (
            <div className="overflow-x-auto border border-border">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Ledger</th>
                    <th className="px-3 py-2">Nature</th>
                    <th className="px-3 py-2 text-right">Debit (৳)</th>
                    <th className="px-3 py-2 text-right">Credit (৳)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {plan.lines.map((line) => (
                    <tr key={line.accountId}>
                      <td className="px-3 py-2 font-mono text-xs">{line.code}</td>
                      <td className="px-3 py-2">{line.name}</td>
                      <td className="px-3 py-2">{natureLabels[line.nature]}</td>
                      <td className="px-3 py-2 text-right">{line.debit ? taka(line.debit) : ""}</td>
                      <td className="px-3 py-2 text-right">{line.credit ? taka(line.credit) : ""}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-border font-semibold">
                  <tr>
                    <td className="px-3 py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="px-3 py-2 text-right">{taka(plan.totalDebit)}</td>
                    <td className="px-3 py-2 text-right">{taka(plan.totalCredit)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : null}
          {error ? <ErrorState description={error} title="Not done" /> : null}
          {can("accounting.update") ? (
            <Button
              disabled={plan.problems.length > 0 || runMutation.isPending}
              onClick={() => runMutation.mutate()}
              type="button"
            >
              Confirm: set the opening balances of {plan.target.name}
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
};

export { CarryForwardPanel };
