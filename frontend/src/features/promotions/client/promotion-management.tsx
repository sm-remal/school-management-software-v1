"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { annualLabels, defaultYears, readyToRun } from "../types/promotion.types";
import { ClassPromotionPanel } from "./class-promotion-panel";
import { getPlan, runClass } from "./promotion-api";

// Year-end promotion: every class of last year with what will happen to its
// students; open a class to decide and confirm, or confirm every ready class.
const PromotionManagement = () => {
  const { accessToken, assignedBranches, csrfToken } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [fromChoice, setFromChoice] = useState<string | null>(null);
  const [toChoice, setToChoice] = useState<string | null>(null);
  const [openClassId, setOpenClassId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;

  const yearsQuery = useQuery({
    enabled: Boolean(branchId && accessToken),
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const classesQuery = useQuery({
    enabled: Boolean(branchId && accessToken),
    queryKey: queryKeys.classes.list(branchId ?? ""),
    queryFn: () => listClasses(branchId ?? "", accessToken ?? ""),
  });
  const years = yearsQuery.data?.data ?? [];
  const defaults = defaultYears(years);
  const fromYearId = fromChoice ?? defaults.fromYearId;
  const toYearId = toChoice ?? defaults.toYearId;
  const planQuery = useQuery({
    enabled: Boolean(branchId && accessToken && fromYearId && toYearId && fromYearId !== toYearId),
    queryKey: queryKeys.promotions.plan(branchId ?? "", fromYearId ?? "", toYearId ?? ""),
    queryFn: () => getPlan(branchId ?? "", fromYearId ?? "", toYearId ?? "", accessToken ?? ""),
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
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.promotions.all(branchId) });
  const plan = planQuery.data?.data;
  const open = plan?.classes.find((entry) => entry.class.id === openClassId) ?? null;
  const ready = (plan?.classes ?? []).filter(readyToRun);
  const classes = [...(classesQuery.data?.data ?? [])]
    .filter((entry) => entry.status === "ACTIVE")
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  // Lowest class first, so promoted students get the first rolls of their new class.
  const confirmAll = async () => {
    if (!fromYearId || !toYearId) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    const moved: string[] = [];
    try {
      for (const entry of ready) {
        await runClass(branchId, { fromYearId, toYearId, classId: entry.class.id }, accessToken, requireCsrf());
        moved.push(entry.class.name);
      }
      setNotice(`Moved: ${moved.join(", ") || "nothing"}.`);
    } catch (runError) {
      setError(
        `${moved.length > 0 ? `Moved ${moved.join(", ")}; then: ` : ""}${feeMessage(runError, "A class could not be moved.")}`,
      );
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Move each class's students into next year: up a class by the annual result, repeat, or graduate after the last class."
        title="Year-end promotion"
      />
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="promotion-branch" label="Branch">
          <select
            className={selectClassName}
            id="promotion-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setFromChoice(null);
              setToChoice(null);
              setOpenClassId(null);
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
        <Field id="promotion-from" label="From (last year)">
          <select className={selectClassName} id="promotion-from" onChange={(event) => setFromChoice(event.target.value)} value={fromYearId ?? ""}>
            <option value="">Choose</option>
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " (current)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field id="promotion-to" label="To (next year)">
          <select className={selectClassName} id="promotion-to" onChange={(event) => setToChoice(event.target.value)} value={toYearId ?? ""}>
            <option value="">Choose</option>
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!toYearId && yearsQuery.data ? (
        <EmptyState
          description="Create next year on the Academic years page first. It must start after this year ends."
          title="No next year"
        />
      ) : null}
      {planQuery.isPending && planQuery.fetchStatus !== "idle" ? <LoadingState label="Loading the plan" /> : null}
      {planQuery.isError ? (
        <ErrorState description={feeMessage(planQuery.error, "Please try again.")} title="The plan could not be loaded" />
      ) : null}
      {error ? <ErrorState description={error} title="Not finished" /> : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p> : null}

      {plan ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              {plan.from.name} (ends {plan.from.endDate}) → {plan.to.name} (starts {plan.to.startDate}). Next year is not
              made current here; switch it on the Academic years page when ready.
            </p>
            <Button disabled={busy || ready.length === 0} onClick={() => void confirmAll()} type="button">
              Confirm all ready classes ({ready.length})
            </Button>
          </div>
          {plan.classes.length === 0 ? (
            <EmptyState description="Nobody is enrolled in this year." title="No students" />
          ) : (
            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2">Next class</th>
                    <th className="px-3 py-2">Annual result</th>
                    <th className="px-3 py-2 text-right">Students</th>
                    <th className="px-3 py-2">Plan</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {plan.classes.map((entry) => (
                    <tr key={entry.class.id}>
                      <td className="px-3 py-2 font-medium">{entry.class.name}</td>
                      <td className="px-3 py-2">{entry.target?.name ?? "— (graduate)"}</td>
                      <td className={`px-3 py-2 ${entry.annual === "DRAFT" ? "text-destructive" : ""}`}>{annualLabels[entry.annual]}</td>
                      <td className="px-3 py-2 text-right">{entry.counts.students}</td>
                      <td className="px-3 py-2 text-xs">
                        {entry.counts.done === entry.counts.students
                          ? "Done"
                          : `promote ${entry.counts.promote}, repeat ${entry.counts.repeat}, graduate ${entry.counts.graduate}, skip ${entry.counts.skip}`}
                        {entry.counts.undecided > 0 ? (
                          <span className="block text-destructive">{entry.counts.undecided} to decide</span>
                        ) : null}
                        {entry.counts.done > 0 && entry.counts.done < entry.counts.students ? (
                          <span className="block">{entry.counts.done} done</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Button onClick={() => setOpenClassId(entry.class.id)} size="sm" type="button" variant="outline">
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {open && fromYearId && toYearId ? (
            <ClassPromotionPanel
              accessToken={accessToken}
              branchId={branchId}
              classes={classes}
              fromYearId={fromYearId}
              key={open.class.id}
              onChanged={refresh}
              onClose={() => setOpenClassId(null)}
              plan={open}
              requireCsrf={requireCsrf}
              toYearId={toYearId}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export { PromotionManagement };
