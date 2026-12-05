"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { type AdvanceStatus, monthLabel, statusLabels } from "../types/salary-advance.types";
import { AdvanceDetailPanel } from "./advance-detail-panel";
import { GiveAdvanceForm } from "./give-advance-form";
import { listAdvances } from "./salary-advance-api";

// Salary advances (Payroll step 3): every advance of a branch, giving a new
// one, and opening one to postpone an instalment, take the rest back or
// cancel it.

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const SalaryAdvanceManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [status, setStatus] = useState<AdvanceStatus | "">("ACTIVE");
  const [search, setSearch] = useState("");
  const [giving, setGiving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const today = dhakaToday();
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;

  const listQuery = useQuery({
    enabled: Boolean(branchId && accessToken),
    queryKey: queryKeys.salaryAdvances.list(branchId ?? "", status),
    queryFn: () => listAdvances(branchId ?? "", status, accessToken ?? ""),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const can = (code: string) => permissionCodes.includes(code);
  const text = search.trim().toLowerCase();
  const rows = (listQuery.data?.data ?? []).filter(
    (row) =>
      !text ||
      [row.advanceNo, row.employee.employeeNo, row.employee.fullName].some((value) => value.toLowerCase().includes(text)),
  );
  const totalLeft = rows.reduce((sum, row) => sum + Math.round(row.left * 100), 0) / 100;

  return (
    <section className="space-y-6">
      <PageHeader
        description="Advances against salary, paid back by monthly instalments that the payroll deducts, or all at once."
        title="Salary advances"
      />
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="advance-branch" label="Branch">
          <select
            className={selectClassName}
            id="advance-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setOpenId(null);
              setGiving(false);
            }}
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="advance-status" label="Show">
          <select
            className={selectClassName}
            id="advance-status"
            onChange={(event) => setStatus(event.target.value as AdvanceStatus | "")}
            value={status}
          >
            <option value="ACTIVE">Running</option>
            <option value="CLOSED">Paid back</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="">All</option>
          </select>
        </Field>
        <Field id="advance-search" label="Search">
          <Input
            id="advance-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Advance no., employee no. or name"
            value={search}
          />
        </Field>
      </div>

      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {can("payroll.update") && !giving ? (
        <Button
          onClick={() => {
            setNotice(null);
            setGiving(true);
          }}
          type="button"
        >
          Give an advance
        </Button>
      ) : null}
      {giving ? (
        <GiveAdvanceForm
          accessToken={accessToken}
          branchId={branchId}
          key={branchId}
          onCancel={() => setGiving(false)}
          onDone={async (advance) => {
            setGiving(false);
            setNotice(`${advance.advanceNo} given to ${advance.employee.fullName}.`);
            setOpenId(advance.id);
            await queryClient.invalidateQueries({ queryKey: queryKeys.salaryAdvances.all(branchId) });
          }}
          requireCsrf={requireCsrf}
          today={today}
        />
      ) : null}

      {listQuery.isPending ? <LoadingState label="Loading advances" /> : null}
      {listQuery.isError ? (
        <ErrorState description={salaryMessage(listQuery.error, "Please try again.")} title="Advances could not be loaded" />
      ) : null}
      {listQuery.data ? (
        rows.length === 0 ? (
          <EmptyState description="No advance matches." title="No advances" />
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {rows.length} advance(s); still to recover: {taka(totalLeft)} taka.
            </p>
            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Advance</th>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-right">Recovered</th>
                    <th className="px-3 py-2 text-right">Left</th>
                    <th className="px-3 py-2">Next instalment</th>
                    <th className="px-3 py-2">State</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-3 py-2">
                        <span className="font-medium">{row.advanceNo}</span>
                        <span className="block text-xs text-muted-foreground">{row.givenOn}</span>
                      </td>
                      <td className="px-3 py-2">
                        {row.employee.fullName}
                        <span className="block text-xs text-muted-foreground">{row.employee.employeeNo}</span>
                      </td>
                      <td className="px-3 py-2 text-right">{taka(row.amount)}</td>
                      <td className="px-3 py-2 text-right">{taka(row.recovered)}</td>
                      <td className="px-3 py-2 text-right font-medium">{taka(row.left)}</td>
                      <td className="px-3 py-2">
                        {row.nextInstalment
                          ? `${monthLabel(row.nextInstalment.month)}: ${taka(row.nextInstalment.amount)}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2">{statusLabels[row.status]}</td>
                      <td className="px-3 py-2 text-right">
                        <Button
                          onClick={() => setOpenId(openId === row.id ? null : row.id)}
                          size="sm"
                          type="button"
                          variant={openId === row.id ? "default" : "outline"}
                        >
                          {openId === row.id ? "Opened" : "Open"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : null}

      {openId ? (
        <AdvanceDetailPanel
          accessToken={accessToken}
          advanceId={openId}
          branchId={branchId}
          can={can}
          key={openId}
          onClose={() => setOpenId(null)}
          requireCsrf={requireCsrf}
          today={today}
        />
      ) : null}
    </section>
  );
};

export { SalaryAdvanceManagement };
