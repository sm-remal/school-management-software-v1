"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { searchStudents } from "@/features/fee-discounts/client/fee-discount-api";
import type { DiscountStudent } from "@/features/fee-discounts/types/fee-discount.types";
import { getBillSetup } from "@/features/fee-invoices/client/fee-invoice-api";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { taka } from "@/features/fees/types/fee.types";
import { listSections } from "@/features/sections/client/section-api";
import { DuesReminder } from "@/features/sms/client/dues-reminder";
import { printReport, ReportTable } from "@/features/results/client/result-report-panel";
import { reportCsv, reportHtml } from "@/features/results/types/result-report.types";
import { queryKeys } from "@/lib/client/query-keys";
import {
  agingReport,
  collectionReport,
  duesReport,
  ledgerReport,
  monthlyReport,
  type PrintableReport,
} from "../types/fee-report.types";
import {
  type AgingQuery,
  type DuesQuery,
  getAging,
  getCollection,
  getDues,
  getLedger,
  getMonthly,
  type ReportTarget,
} from "./fee-report-api";

type Tab = "dues" | "aging" | "collection" | "ledger" | "monthly";

const today = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const thisMonth = (): string => today().slice(0, 7);

// The tables of a report on screen, with CSV and print buttons.
const ReportView = ({ report, summary }: Readonly<{ report: PrintableReport; summary?: string }>) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">{summary}</p>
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
      <ReportTable key={table.title} table={table} />
    ))}
  </div>
);

const QueryState = ({
  query,
  label,
}: Readonly<{ query: { isPending: boolean; isError: boolean; error: unknown; fetchStatus: string }; label: string }>) => (
  <>
    {query.isPending && query.fetchStatus !== "idle" ? <LoadingState label={`Loading ${label}`} /> : null}
    {query.isError ? (
      <ErrorState description={feeMessage(query.error, "Please try again.")} title={`The ${label} could not be loaded`} />
    ) : null}
  </>
);

const DuesPanel = ({ accessToken, branchId }: Readonly<{ accessToken: string; branchId: string }>) => {
  const [classId, setClassId] = useState("");
  const [upToMonth, setUpToMonth] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [minDue, setMinDue] = useState("");
  const query: DuesQuery = {
    classId: classId || undefined,
    upToMonth: upToMonth || undefined,
    overdueOnly,
    minDue: minDue.trim() || undefined,
  };
  const setupQuery = useQuery({
    queryKey: queryKeys.feeInvoices.setup(branchId),
    queryFn: () => getBillSetup(branchId, accessToken),
  });
  const duesQuery = useQuery({
    queryKey: queryKeys.feeReports.report("dues", branchId, JSON.stringify(query)),
    queryFn: () => getDues(branchId, query, accessToken),
  });
  const report = duesQuery.data?.data;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="dues-class" label="Class (this year)">
          <select className={selectClassName} id="dues-class" onChange={(event) => setClassId(event.target.value)} value={classId}>
            <option value="">All classes</option>
            {(setupQuery.data?.data.classes ?? []).map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="dues-month" label="Bills up to month (optional)">
          <Input id="dues-month" onChange={(event) => setUpToMonth(event.target.value)} type="month" value={upToMonth} />
        </Field>
        <Field id="dues-min" label="At least (taka)">
          <Input id="dues-min" inputMode="decimal" onChange={(event) => setMinDue(event.target.value)} value={minDue} />
        </Field>
        <label className="flex items-end gap-2 pb-2 text-sm" htmlFor="dues-overdue">
          <input checked={overdueOnly} id="dues-overdue" onChange={(event) => setOverdueOnly(event.target.checked)} type="checkbox" />
          Only students with overdue money
        </label>
      </div>
      <QueryState label="dues list" query={duesQuery} />
      {report ? (
        report.rows.length === 0 ? (
          <EmptyState description="No student owes money with these choices." title="No dues" />
        ) : (
          <div className="space-y-3">
            <DuesReminder
              branchId={branchId}
              filters={{
                ...(classId ? { classId } : {}),
                ...(upToMonth ? { upToMonth } : {}),
                overdueOnly,
                ...(minDue.trim() && Number.isFinite(Number(minDue)) ? { minDue: Number(minDue) } : {}),
              }}
            />
            <ReportView
              report={duesReport(report)}
              summary={`${report.totals.students} student(s) owe ${taka(report.totals.due)} taka, of which ${taka(report.totals.overdue)} is overdue.`}
            />
          </div>
        )
      ) : null}
    </div>
  );
};

// Dues by age (added 2026-12-02): the same dues, by how long they are overdue.
const AgingPanel = ({ accessToken, branchId }: Readonly<{ accessToken: string; branchId: string }>) => {
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [minDue, setMinDue] = useState("");
  const [sort, setSort] = useState<"oldest" | "class">("oldest");
  const query: AgingQuery = {
    classId: classId || undefined,
    sectionId: sectionId || undefined,
    overdueOnly,
    minDue: minDue.trim() || undefined,
    sort,
  };
  const setupQuery = useQuery({
    queryKey: queryKeys.feeInvoices.setup(branchId),
    queryFn: () => getBillSetup(branchId, accessToken),
  });
  const yearId = setupQuery.data?.data.academicYear.id ?? "";
  const sectionsQuery = useQuery({
    enabled: classId !== "" && yearId !== "",
    queryKey: queryKeys.sections.list(branchId, yearId, classId),
    queryFn: () => listSections(branchId, yearId, classId, accessToken),
  });
  const agingQuery = useQuery({
    queryKey: queryKeys.feeReports.report("aging", branchId, JSON.stringify(query)),
    queryFn: () => getAging(branchId, query, accessToken),
  });
  const report = agingQuery.data?.data;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-5">
        <Field id="aging-class" label="Class (this year)">
          <select
            className={selectClassName}
            id="aging-class"
            onChange={(event) => {
              setClassId(event.target.value);
              setSectionId("");
            }}
            value={classId}
          >
            <option value="">All classes</option>
            {(setupQuery.data?.data.classes ?? []).map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="aging-section" label="Section">
          <select
            className={selectClassName}
            disabled={classId === ""}
            id="aging-section"
            onChange={(event) => setSectionId(event.target.value)}
            value={sectionId}
          >
            <option value="">All sections</option>
            {(sectionsQuery.data?.data ?? []).map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="aging-min" label="At least (taka)">
          <Input id="aging-min" inputMode="decimal" onChange={(event) => setMinDue(event.target.value)} value={minDue} />
        </Field>
        <Field id="aging-sort" label="Order">
          <select
            className={selectClassName}
            id="aging-sort"
            onChange={(event) => setSort(event.target.value as "oldest" | "class")}
            value={sort}
          >
            <option value="oldest">Oldest dues first</option>
            <option value="class">Class, section and roll</option>
          </select>
        </Field>
        <label className="flex items-end gap-2 pb-2 text-sm" htmlFor="aging-overdue">
          <input checked={overdueOnly} id="aging-overdue" onChange={(event) => setOverdueOnly(event.target.checked)} type="checkbox" />
          Only students with overdue money
        </label>
      </div>
      <QueryState label="dues by age" query={agingQuery} />
      {report ? (
        report.rows.length === 0 ? (
          <EmptyState description="No student owes money with these choices." title="No dues" />
        ) : (
          <ReportView
            report={agingReport(report)}
            summary={`${report.totals.students} student(s) owe ${taka(report.totals.total)} taka; ${taka(report.totals.amounts.over90)} of it is over 90 days old.`}
          />
        )
      ) : null}
    </div>
  );
};

const CollectionPanel = ({ accessToken, target }: Readonly<{ accessToken: string; target: ReportTarget }>) => {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const ready = Boolean(from && to);
  const collectionQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.feeReports.report("collection", target, `${from}:${to}`),
    queryFn: () => getCollection(target, from, to, accessToken),
  });
  const report = collectionQuery.data?.data;

  return (
    <div className="space-y-4">
      <div className="grid max-w-xl gap-4 md:grid-cols-2">
        <Field id="collection-from" label="From">
          <Input id="collection-from" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
        </Field>
        <Field id="collection-to" label="To">
          <Input id="collection-to" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
        </Field>
      </div>
      <QueryState label="collection report" query={collectionQuery} />
      {report ? (
        <ReportView
          report={collectionReport(report)}
          summary={`Received ${taka(report.totals.received.amount)} taka on ${report.totals.received.count} receipt(s); refunded ${taka(report.totals.refunded.amount)}; net ${taka(report.totals.net)} taka.`}
        />
      ) : null}
    </div>
  );
};

const LedgerPanel = ({ accessToken, branchId }: Readonly<{ accessToken: string; branchId: string }>) => {
  const [search, setSearch] = useState("");
  const [student, setStudent] = useState<DiscountStudent | null>(null);
  const [yearId, setYearId] = useState("");
  const term = search.trim();
  const studentsQuery = useQuery({
    enabled: student === null && term.length >= 2,
    queryKey: queryKeys.feeDiscounts.students(branchId, term),
    queryFn: () => searchStudents(branchId, term, accessToken),
  });
  const ledgerQuery = useQuery({
    enabled: student !== null,
    queryKey: queryKeys.feeReports.report("ledger", branchId, `${student?.id ?? ""}:${yearId}`),
    queryFn: () => getLedger(branchId, student?.id ?? "", yearId || undefined, accessToken),
  });
  const ledger = ledgerQuery.data?.data;

  if (!student) {
    return (
      <div className="max-w-xl space-y-2">
        <Field id="ledger-student" label="Student (name, student ID or admission number)">
          <Input id="ledger-student" onChange={(event) => setSearch(event.target.value)} placeholder="Type at least 2 letters" value={search} />
        </Field>
        {studentsQuery.data ? (
          studentsQuery.data.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active student found.</p>
          ) : (
            <ul className="divide-y divide-border border border-border">
              {studentsQuery.data.data.map((entry) => (
                <li key={entry.id}>
                  <button className="w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => setStudent(entry)} type="button">
                    <span className="font-medium">{entry.name}</span> ({entry.studentNumber})
                    <span className="text-muted-foreground">
                      {entry.className ? ` — ${entry.className}${entry.rollNumber ? `, roll ${entry.rollNumber}` : ""}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <p className="text-sm">
          <span className="font-medium">{student.name}</span> ({student.studentNumber})
        </p>
        <Field id="ledger-year" label="Period">
          <select className={selectClassName} id="ledger-year" onChange={(event) => setYearId(event.target.value)} value={yearId}>
            <option value="">All years</option>
            {(ledger?.years ?? []).map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " (current)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Button
          onClick={() => {
            setStudent(null);
            setYearId("");
          }}
          type="button"
          variant="outline"
        >
          Another student
        </Button>
      </div>
      <QueryState label="ledger" query={ledgerQuery} />
      {ledger ? (
        ledger.entries.length === 0 && ledger.opening === 0 ? (
          <EmptyState description="This student has no bills or payments in this period." title="Nothing yet" />
        ) : (
          <ReportView report={ledgerReport(ledger)} summary={`Balance due: ${taka(ledger.closing)} taka.`} />
        )
      ) : null}
    </div>
  );
};

const MonthlyPanel = ({ accessToken, target }: Readonly<{ accessToken: string; target: ReportTarget }>) => {
  const [month, setMonth] = useState(thisMonth);
  const monthlyQuery = useQuery({
    enabled: Boolean(month),
    queryKey: queryKeys.feeReports.report("monthly", target, month),
    queryFn: () => getMonthly(target, month, accessToken),
  });
  const summary = monthlyQuery.data?.data;

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <Field id="monthly-month" label="Month">
          <Input id="monthly-month" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
        </Field>
      </div>
      <QueryState label="monthly summary" query={monthlyQuery} />
      {summary ? (
        summary.totals.bills === 0 && summary.totals.cancelled === 0 ? (
          <EmptyState description="No bills were made for this month." title="No bills" />
        ) : (
          <ReportView
            report={monthlyReport(summary)}
            summary={`${summary.totals.bills} bill(s), net ${taka(summary.totals.net)} taka, paid ${taka(summary.totals.paid)}, due ${taka(summary.totals.due)}.`}
          />
        )
      ) : null}
    </div>
  );
};

// Fee reports (Phase 8 step 6): dues list, collection, student ledger and the
// monthly summary. All-branch users can see collection and the monthly
// summary for every branch together.
const FeeReportManagement = () => {
  const { accessToken, assignedBranches, globalPermissionCodes } = useAuth();
  const canAll = globalPermissionCodes.includes("fees.read");
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("dues");
  const branchId = selected ?? assignedBranches[0]?.id ?? null;

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  const allowsAll = tab === "collection" || tab === "monthly";
  const target: ReportTarget = branchId === "all" && allowsAll ? "all" : branchId;
  const branchForBranchTabs = branchId === "all" ? (assignedBranches[0]?.id ?? "") : branchId;
  const tabs: { id: Tab; label: string }[] = [
    { id: "dues", label: "Dues list" },
    { id: "aging", label: "Dues by age" },
    { id: "collection", label: "Collection" },
    { id: "ledger", label: "Student ledger" },
    { id: "monthly", label: "Monthly summary" },
  ];

  return (
    <section className="space-y-6">
      <PageHeader
        description="Who owes what, money received and refunded, a student's full fee history, and each month's bills."
        title="Fee reports"
      />
      <div className="w-full max-w-xs">
        <Field id="reports-branch" label="Branch">
          <select
            className={selectClassName}
            id="reports-branch"
            onChange={(event) => setSelected(event.target.value)}
            value={allowsAll ? branchId : branchForBranchTabs}
          >
            {canAll && allowsAll ? <option value="all">All branches</option> : null}
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {tabs.map((item) => (
          <Button
            aria-selected={tab === item.id}
            key={item.id}
            onClick={() => setTab(item.id)}
            role="tab"
            type="button"
            variant={tab === item.id ? "default" : "outline"}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {tab === "dues" ? <DuesPanel accessToken={accessToken} branchId={branchForBranchTabs} key={branchForBranchTabs} /> : null}
      {tab === "aging" ? <AgingPanel accessToken={accessToken} branchId={branchForBranchTabs} key={branchForBranchTabs} /> : null}
      {tab === "collection" ? <CollectionPanel accessToken={accessToken} key={target} target={target} /> : null}
      {tab === "ledger" ? <LedgerPanel accessToken={accessToken} branchId={branchForBranchTabs} key={branchForBranchTabs} /> : null}
      {tab === "monthly" ? <MonthlyPanel accessToken={accessToken} key={target} target={target} /> : null}
    </section>
  );
};

export { FeeReportManagement };
