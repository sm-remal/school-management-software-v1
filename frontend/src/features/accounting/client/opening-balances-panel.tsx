"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import {
  natureLabels,
  type OpeningBalances,
  type OpeningDraft,
  summarizeOpening,
  taka,
} from "../types/accounting.types";
import { getOpeningBalances, listFiscalYears, saveOpeningBalances } from "./accounting-api";
import { type AccountingPanelProps, accountingMessage } from "./accounting-shared";

// Opening balances (step 9a): what each asset, liability and fund ledger held
// when the fiscal year began. Income and expense ledgers start each year at
// zero. The debit and credit totals should agree.

const amountText = (value: number): string => (value === 0 ? "" : String(value));

const OpeningSheet = ({
  accessToken,
  branchId,
  requireCsrf,
  can,
  balances,
}: AccountingPanelProps & Readonly<{ balances: OpeningBalances }>) => {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<OpeningDraft>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const year = balances.fiscalYear;
  const editable = can("accounting.update") && !year.isClosed;
  const summary = summarizeOpening(balances.lines, draft);
  const invalid = new Set(summary.invalid);

  const saveMutation = useMutation({
    mutationFn: () => saveOpeningBalances(branchId, year.id, summary.changed, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setDraft({});
      setError(null);
      setNotice(`${response.data.saved} balance${response.data.saved === 1 ? "" : "s"} saved.`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounting.all(branchId) });
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The opening balances could not be saved.")),
  });

  if (balances.lines.length === 0) {
    return (
      <EmptyState
        description="Add asset, liability or fund ledgers to the chart of accounts first."
        title="No ledgers take opening balances"
      />
    );
  }

  const change = (accountId: string, side: "debit" | "credit", value: string) => {
    const line = balances.lines.find((entry) => entry.accountId === accountId);
    const current = draft[accountId] ?? {
      debit: amountText(line?.debit ?? 0),
      credit: amountText(line?.credit ?? 0),
    };
    setNotice(null);
    setDraft({ ...draft, [accountId]: { ...current, [side]: value } });
  };
  const valueOf = (accountId: string, side: "debit" | "credit", saved: number) =>
    draft[accountId]?.[side] ?? amountText(saved);

  return (
    <div className="space-y-4">
      {year.isClosed ? (
        <p className="text-sm text-muted-foreground">Fiscal year {year.name} is closed; reopen it to change these.</p>
      ) : null}
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Ledger</th>
              <th className="px-4 py-3">Nature</th>
              <th className="px-4 py-3 text-right">Debit (৳)</th>
              <th className="px-4 py-3 text-right">Credit (৳)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {balances.lines.map((line) => (
              <tr className={invalid.has(line.accountId) ? "bg-destructive/10" : undefined} key={line.accountId}>
                <td className="px-4 py-2 font-mono text-xs">{line.code}</td>
                <td className="px-4 py-2">
                  {line.name}
                  {line.isActive ? null : <span className="text-muted-foreground"> (inactive)</span>}
                </td>
                <td className="px-4 py-2">{natureLabels[line.nature]}</td>
                {(["debit", "credit"] as const).map((side) => (
                  <td className="px-4 py-2 text-right" key={side}>
                    {editable ? (
                      <Input
                        aria-label={`${line.code} ${side}`}
                        className="ml-auto w-36 text-right"
                        inputMode="decimal"
                        onChange={(event) => change(line.accountId, side, event.target.value)}
                        value={valueOf(line.accountId, side, line[side])}
                      />
                    ) : (
                      taka(line[side])
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-border font-semibold">
            <tr>
              <td className="px-4 py-3" colSpan={3}>
                Total
              </td>
              <td className="px-4 py-3 text-right">{taka(summary.totalDebit)}</td>
              <td className="px-4 py-3 text-right">{taka(summary.totalCredit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {summary.difference === 0 ? (
        <p className="text-sm text-emerald-700">Debit and credit agree.</p>
      ) : (
        <p className="text-sm text-destructive">
          Debit and credit differ by ৳{taka(Math.abs(summary.difference))} (
          {summary.difference > 0 ? "more debit" : "more credit"}). Check the figures, or put the difference in the
          general fund.
        </p>
      )}
      {invalid.size > 0 ? (
        <p className="text-sm text-destructive">
          Fix the marked rows: use numbers with at most two decimals, and fill either debit or credit, not both.
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}
      {editable ? (
        <div className="flex gap-2">
          <Button
            disabled={summary.changed.length === 0 || invalid.size > 0 || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            type="button"
          >
            Save {summary.changed.length > 0 ? `(${summary.changed.length} changed)` : ""}
          </Button>
          <Button
            disabled={Object.keys(draft).length === 0}
            onClick={() => setDraft({})}
            type="button"
            variant="outline"
          >
            Undo changes
          </Button>
        </div>
      ) : null}
    </div>
  );
};

const OpeningBalancesPanel = (props: AccountingPanelProps) => {
  const { accessToken, branchId } = props;
  const [selected, setSelected] = useState("");

  const yearsQuery = useQuery({
    queryKey: queryKeys.accounting.fiscalYears(branchId),
    queryFn: () => listFiscalYears(branchId, accessToken),
  });
  const years = yearsQuery.data?.data ?? [];
  // The selected year, else the latest open year, else the latest year.
  const fiscalYearId = selected || (years.find((year) => !year.isClosed) ?? years[0])?.id || "";
  const balancesQuery = useQuery({
    queryKey: queryKeys.accounting.openings(branchId, fiscalYearId),
    queryFn: () => getOpeningBalances(branchId, fiscalYearId, accessToken),
    enabled: fiscalYearId !== "",
  });

  if (yearsQuery.isPending) return <LoadingState label="Loading fiscal years" />;
  if (yearsQuery.isError) {
    return (
      <ErrorState
        description={accountingMessage(yearsQuery.error, "Please try again.")}
        title="Fiscal years could not be loaded"
      />
    );
  }
  if (years.length === 0) {
    return <EmptyState description="Add a fiscal year first, in the Fiscal years tab." title="No fiscal years" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-xs">
          <Field id="opening-year" label="Fiscal year">
            <select
              className={selectClassName}
              id="opening-year"
              onChange={(event) => setSelected(event.target.value)}
              value={fiscalYearId}
            >
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {`${year.name} (${year.startDate} to ${year.endDate})${year.isClosed ? " · closed" : ""}`}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="max-w-xl text-sm text-muted-foreground">
          What each asset, liability and fund ledger held on the first day of the year. Income and expense ledgers start
          every year at zero.
        </p>
      </div>
      {balancesQuery.isPending ? <LoadingState label="Loading opening balances" /> : null}
      {balancesQuery.isError ? (
        <ErrorState
          description={accountingMessage(balancesQuery.error, "Please try again.")}
          title="Opening balances could not be loaded"
        />
      ) : null}
      {balancesQuery.data ? (
        <OpeningSheet {...props} balances={balancesQuery.data.data} key={fiscalYearId} />
      ) : null}
    </div>
  );
};

export { OpeningBalancesPanel };
