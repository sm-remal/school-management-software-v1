"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { listAccounts, listFiscalYears } from "@/features/accounting/client/accounting-api";
import { accountingMessage, today } from "@/features/accounting/client/accounting-shared";
import { useAuth } from "@/features/auth/client/auth-provider";
import { printReport, ReportTable } from "@/features/results/client/result-report-panel";
import { reportCsv, reportHtml } from "@/features/results/types/result-report.types";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { type AccountingReport, getAccountingReport, type ReportKind, type ReportRequest } from "./accounting-report-api";

// Accounting reports (general accounting step 9c), one branch at a time and
// inside one fiscal year. See docs/ACCOUNTING.md#reports.

const tabs: readonly { id: ReportKind; label: string; asOn?: boolean }[] = [
  { id: "ledger", label: "Ledger" },
  { id: "cash-book", label: "Cash book" },
  { id: "bank-book", label: "Bank book" },
  { id: "trial-balance", label: "Trial balance", asOn: true },
  { id: "income-expenditure", label: "Income & expenditure" },
  { id: "receipts-payments", label: "Receipts & payments" },
  { id: "balance-sheet", label: "Balance sheet", asOn: true },
];

const ReportView = ({ report }: Readonly<{ report: AccountingReport }>) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">{report.summary}</p>
      <div className="flex gap-2">
        <Button
          onClick={() =>
            saveBlob(new Blob([reportCsv(report.heading, report.tables)], { type: "text/csv;charset=utf-8" }), report.fileName)
          }
          type="button"
          variant="outline"
        >
          Download CSV (Excel)
        </Button>
        <Button
          onClick={() => printReport(reportHtml(report.heading, report.tables, report.signatures))}
          type="button"
          variant="outline"
        >
          Print
        </Button>
      </div>
    </div>
    {report.tables.map((table) => (
      <div className="space-y-1" key={table.title}>
        <ReportTable table={table} />
        {table.note ? <p className="text-xs text-muted-foreground">{table.note}</p> : null}
      </div>
    ))}
  </div>
);

const BranchReports = ({ accessToken, branchId }: Readonly<{ accessToken: string; branchId: string }>) => {
  const now = today();
  const [tab, setTab] = useState<ReportKind>("ledger");
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState(now);
  const [accountId, setAccountId] = useState("");

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounting.accounts(branchId),
    queryFn: () => listAccounts(branchId, accessToken),
  });
  const yearsQuery = useQuery({
    queryKey: queryKeys.accounting.fiscalYears(branchId),
    queryFn: () => listFiscalYears(branchId, accessToken),
  });
  // The range starts with the fiscal year that holds today, unless chosen.
  const currentYear = yearsQuery.data?.data.find((year) => year.startDate <= now && now <= year.endDate);
  const start = from ?? currentYear?.startDate ?? `${now.slice(0, 4)}-01-01`;

  const accounts = accountsQuery.data?.data ?? [];
  const ledgers = accounts.filter((account) => !account.isGroup);
  const bookType = tab === "cash-book" ? "CASH" : tab === "bank-book" ? "BANK" : null;
  const choices = bookType ? ledgers.filter((account) => account.accountType === bookType) : ledgers;
  const asOn = tabs.find((entry) => entry.id === tab)?.asOn === true;

  const request: ReportRequest | null =
    tab === "ledger"
      ? accountId
        ? { kind: "ledger", branchId, accountId, from: start, to }
        : null
      : tab === "cash-book" || tab === "bank-book"
        ? { kind: tab, branchId, accountId, from: start, to }
        : tab === "trial-balance" || tab === "balance-sheet"
          ? { kind: tab, branchId, date: to }
          : { kind: tab, branchId, from: start, to };
  const reportQuery = useQuery({
    queryKey: queryKeys.accountingReports.report(JSON.stringify(request)),
    queryFn: () => getAccountingReport(request as ReportRequest, accessToken),
    enabled: request !== null && start <= to,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {tabs.map((item) => (
          <Button
            aria-selected={tab === item.id}
            key={item.id}
            onClick={() => {
              setTab(item.id);
              setAccountId("");
            }}
            role="tab"
            type="button"
            variant={tab === item.id ? "default" : "outline"}
          >
            {item.label}
          </Button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        {asOn ? null : (
          <Field id="report-from" label="From">
            <Input id="report-from" onChange={(event) => setFrom(event.target.value)} type="date" value={start} />
          </Field>
        )}
        <Field id="report-to" label={asOn ? "As on" : "To"}>
          <Input id="report-to" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
        </Field>
        {tab === "ledger" || bookType ? (
          <div className="md:col-span-2">
            <Field id="report-account" label={tab === "ledger" ? "Ledger" : bookType === "CASH" ? "Cash ledger" : "Bank ledger"}>
              <select
                className={selectClassName}
                id="report-account"
                onChange={(event) => setAccountId(event.target.value)}
                value={accountId}
              >
                <option value="">{tab === "ledger" ? "Choose a ledger" : "All"}</option>
                {choices.map((account) => (
                  <option key={account.id} value={account.id}>
                    {`${account.code} ${account.name}${account.isActive ? "" : " (inactive)"}`}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        A report stays inside one fiscal year. Only posted vouchers count; a reversed voucher and its reversal cancel out.
      </p>

      {start > to ? <p className="text-sm text-destructive">The start date is after the end date.</p> : null}
      {request === null ? (
        <EmptyState description="Choose a ledger to see its entries." title="No ledger chosen" />
      ) : null}
      {reportQuery.isFetching && !reportQuery.data ? <LoadingState label="Preparing the report" /> : null}
      {reportQuery.isError ? (
        <ErrorState description={accountingMessage(reportQuery.error, "Please try again.")} title="The report could not be prepared" />
      ) : null}
      {reportQuery.data && request !== null ? <ReportView report={reportQuery.data.data} /> : null}
    </div>
  );
};

const AccountingReportManagement = () => {
  const { accessToken, assignedBranches } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const branchId = selected ?? assignedBranches[0]?.id ?? null;

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  return (
    <section className="space-y-6">
      <PageHeader
        description="Ledgers, cash and bank books, trial balance, income and expenditure, receipts and payments, and the balance sheet."
        title="Accounting reports"
      />
      <div className="w-full max-w-xs">
        <Field id="accounting-reports-branch" label="Branch">
          <select
            className={selectClassName}
            id="accounting-reports-branch"
            onChange={(event) => setSelected(event.target.value)}
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <BranchReports accessToken={accessToken} branchId={branchId} key={branchId} />
    </section>
  );
};

export { AccountingReportManagement };
