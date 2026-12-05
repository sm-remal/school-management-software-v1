"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { filterRows, type RowFilter } from "../types/employee-salary.types";
import { assignMany, getOverview } from "./employee-salary-api";
import { EmployeeSalaryPanel } from "./employee-salary-panel";

// Employee salaries (Payroll step 2): every employee of a branch with the pay
// scale in effect on a date. Open one to give a pay scale with own values, or
// tick several to give them one pay scale from one date.

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const EmployeeSalaryManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [date, setDate] = useState(dhakaToday);
  const [filter, setFilter] = useState<RowFilter>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState({ structureId: "", effectiveFrom: dhakaToday(), note: "" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

  const overviewQuery = useQuery({
    enabled: Boolean(branchId && accessToken && validDate),
    queryKey: queryKeys.employeeSalaries.overview(branchId ?? "", date),
    queryFn: () => getOverview(branchId ?? "", date, accessToken ?? ""),
  });

  const bulkMutation = useMutation({
    mutationFn: () => {
      if (!branchId || !accessToken) throw new Error("Choose a branch.");
      if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      if (!bulk.structureId) throw new Error("Choose a pay scale.");
      return assignMany(
        branchId,
        {
          employeeIds: [...ticked],
          structureId: bulk.structureId,
          effectiveFrom: bulk.effectiveFrom,
          note: bulk.note.trim() || null,
        },
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async (response) => {
      setError(null);
      setTicked(new Set());
      setNotice(`${response.data.saved} employee(s) given the pay scale from ${bulk.effectiveFrom}.`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.employeeSalaries.all(branchId ?? "") });
    },
    onError: (mutationError) =>
      setError(
        mutationError instanceof ApiError
          ? salaryMessage(mutationError, "The pay scale could not be given.")
          : mutationError.message,
      ),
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
  const editable = can("payroll.update");
  const overview = overviewQuery.data?.data;
  const rows = overview ? filterRows(overview.rows, filter, search) : [];
  const tickable = rows.filter((row) => row.employee.status === "ACTIVE");
  const allTicked = tickable.length > 0 && tickable.every((row) => ticked.has(row.employee.id));
  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTicked(next);
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Give each employee a pay scale from a date, with their own amounts where needed. Earlier salaries stay in the history."
        title="Employee salaries"
      />
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="salary-branch" label="Branch">
          <select
            className={selectClassName}
            id="salary-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setOpenId(null);
              setTicked(new Set());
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
        <Field id="salary-date" label="Salary on">
          <Input id="salary-date" onChange={(event) => setDate(event.target.value)} type="date" value={date} />
        </Field>
        <Field id="salary-filter" label="Show">
          <select
            className={selectClassName}
            id="salary-filter"
            onChange={(event) => setFilter(event.target.value as RowFilter)}
            value={filter}
          >
            <option value="all">Everyone</option>
            <option value="without">No salary yet</option>
            <option value="with">With a salary</option>
          </select>
        </Field>
        <Field id="salary-search" label="Search">
          <Input
            id="salary-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Number, name or post"
            value={search}
          />
        </Field>
      </div>

      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {!validDate ? <p className="text-sm text-destructive">Choose a date.</p> : null}
      {validDate && overviewQuery.isPending ? <LoadingState label="Loading employee salaries" /> : null}
      {overviewQuery.isError ? (
        <ErrorState
          description={salaryMessage(overviewQuery.error, "Please try again.")}
          title="Employee salaries could not be loaded"
        />
      ) : null}

      {overview ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {overview.summary.employees} employee(s): {overview.summary.withSalary} with a salary,{" "}
            {overview.summary.withoutSalary} without. Total net on {overview.date}: {taka(overview.summary.totalNet)} taka.
          </p>

          {editable && ticked.size > 0 ? (
            <div className="space-y-3 border border-border bg-card p-4">
              <p className="font-medium">Give {ticked.size} ticked employee(s) one pay scale</p>
              <div className="grid gap-4 md:grid-cols-3">
                <Field id="bulk-scale" label="Pay scale">
                  <select
                    className={selectClassName}
                    id="bulk-scale"
                    onChange={(event) => setBulk({ ...bulk, structureId: event.target.value })}
                    value={bulk.structureId}
                  >
                    <option value="">Choose</option>
                    {overview.payScales
                      .filter((scale) => scale.status === "ACTIVE")
                      .map((scale) => (
                        <option key={scale.id} value={scale.id}>
                          {scale.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field id="bulk-from" label="From">
                  <Input
                    id="bulk-from"
                    onChange={(event) => setBulk({ ...bulk, effectiveFrom: event.target.value })}
                    type="date"
                    value={bulk.effectiveFrom}
                  />
                </Field>
                <Field id="bulk-note" label="Note (optional)">
                  <Input
                    id="bulk-note"
                    maxLength={300}
                    onChange={(event) => setBulk({ ...bulk, note: event.target.value })}
                    value={bulk.note}
                  />
                </Field>
              </div>
              <div className="flex gap-2">
                <Button
                  disabled={bulkMutation.isPending || !bulk.structureId}
                  onClick={() => {
                    setNotice(null);
                    bulkMutation.mutate();
                  }}
                  type="button"
                >
                  Give the pay scale
                </Button>
                <Button onClick={() => setTicked(new Set())} type="button" variant="outline">
                  Clear ticks
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Own amounts are set on each employee&apos;s page. Nobody is changed if one employee cannot take it.
              </p>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <EmptyState description="No employee matches." title="No employees" />
          ) : (
            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <tr>
                    {editable ? (
                      <th className="px-3 py-2">
                        <input
                          aria-label="Tick every active employee shown"
                          checked={allTicked}
                          onChange={() =>
                            setTicked(allTicked ? new Set() : new Set(tickable.map((row) => row.employee.id)))
                          }
                          type="checkbox"
                        />
                      </th>
                    ) : null}
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Post</th>
                    <th className="px-3 py-2">Pay scale</th>
                    <th className="px-3 py-2 text-right">Gross</th>
                    <th className="px-3 py-2 text-right">Net</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => {
                    const { employee, current } = row;
                    return (
                      <tr className={employee.status === "ACTIVE" ? undefined : "text-muted-foreground"} key={employee.id}>
                        {editable ? (
                          <td className="px-3 py-2">
                            {employee.status === "ACTIVE" ? (
                              <input
                                aria-label={`Tick ${employee.fullName}`}
                                checked={ticked.has(employee.id)}
                                onChange={() => toggle(employee.id)}
                                type="checkbox"
                              />
                            ) : null}
                          </td>
                        ) : null}
                        <td className="px-3 py-2">
                          <span className="font-medium">{employee.fullName}</span>
                          <span className="block text-xs text-muted-foreground">
                            {employee.employeeNo}
                            {employee.status === "ACTIVE" ? "" : " · inactive"}
                          </span>
                        </td>
                        <td className="px-3 py-2">{employee.designationName ?? "—"}</td>
                        <td className="px-3 py-2">
                          {current ? (
                            <>
                              {current.payScaleName}
                              <span className="block text-xs text-muted-foreground">
                                from {current.effectiveFrom}
                                {current.ownValueCount > 0 ? ` · ${current.ownValueCount} own value(s)` : ""}
                              </span>
                            </>
                          ) : (
                            <span className="text-amber-700">No salary</span>
                          )}
                          {row.nextFrom ? (
                            <span className="block text-xs text-muted-foreground">changes from {row.nextFrom}</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right">{current ? taka(current.totals.additions) : "—"}</td>
                        <td className="px-3 py-2 text-right font-medium">{current ? taka(current.totals.net) : "—"}</td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            onClick={() => setOpenId(openId === employee.id ? null : employee.id)}
                            size="sm"
                            type="button"
                            variant={openId === employee.id ? "default" : "outline"}
                          >
                            {openId === employee.id ? "Opened" : "Open"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {openId ? (
            <EmployeeSalaryPanel
              accessToken={accessToken}
              branchId={branchId}
              can={can}
              date={overview.date}
              employeeId={openId}
              key={`${openId}:${overview.date}`}
              onClose={() => setOpenId(null)}
              requireCsrf={requireCsrf}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export { EmployeeSalaryManagement };
