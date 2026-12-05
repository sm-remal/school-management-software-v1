"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, type SalaryPanelProps, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { kindLabel, type SalaryLine, taka, valueText } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { type EmployeeSalary, type OwnDraft, ownValues, type SalaryPreview } from "../types/employee-salary.types";
import { EmployeePayslips } from "./employee-payslips";
import { assignSalary, deleteAssignment, getEmployeeSalary, previewSalary } from "./employee-salary-api";

// One employee's salary (Payroll step 2): the salary on a date, the history,
// and a form to give a pay scale from a date with the employee's own values.

const Breakdown = ({ lines, totals }: Readonly<{ lines: readonly SalaryLine[]; totals: SalaryPreview["totals"] }>) => (
  <div className="overflow-x-auto border border-border bg-card">
    <table className="min-w-full text-left text-sm">
      <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <tr>
          <th className="px-3 py-2">Component</th>
          <th className="px-3 py-2">Pay scale</th>
          <th className="px-3 py-2">Own value</th>
          <th className="px-3 py-2 text-right">Taka</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {lines.map((line) => (
          <tr className={line.component.status === "ACTIVE" ? undefined : "text-muted-foreground"} key={line.component.id}>
            <td className="px-3 py-2">
              <span className="font-medium">{line.component.name}</span>
              <span className="block text-xs text-muted-foreground">{kindLabel(line.component)}</span>
            </td>
            <td className="px-3 py-2">{line.cell ? valueText(line.component, line.cell.value) : "—"}</td>
            <td className="px-3 py-2">
              {line.ownValue === null || line.ownValue === undefined ? "—" : valueText(line.component, line.ownValue)}
            </td>
            <td className="px-3 py-2 text-right">
              {line.component.isAddition ? "" : "− "}
              {taka(line.amount)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t border-border font-medium">
        <tr>
          <td className="px-3 py-2" colSpan={3}>
            Gross / deductions / net
          </td>
          <td className="px-3 py-2 text-right">
            {taka(totals.additions)} / − {taka(totals.deductions)} / {taka(totals.net)}
          </td>
        </tr>
      </tfoot>
    </table>
  </div>
);

const EmployeeSalaryPanel = ({
  accessToken,
  requireCsrf,
  can,
  branchId,
  employeeId,
  date,
  onClose,
}: SalaryPanelProps & Readonly<{ branchId: string; employeeId: string; date: string; onClose: () => void }>) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<{ structureId: string; effectiveFrom: string; note: string; own: OwnDraft } | null>(
    null,
  );
  const [preview, setPreview] = useState<SalaryPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const salaryQuery = useQuery({
    queryKey: queryKeys.employeeSalaries.employee(branchId, employeeId, date),
    queryFn: () => getEmployeeSalary(branchId, employeeId, date, accessToken),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.employeeSalaries.all(branchId) });

  const inputOf = (salary: EmployeeSalary) => {
    if (!form) throw new Error("Open the form first.");
    const result = ownValues(
      salary.components.filter((component) => component.status === "ACTIVE"),
      form.own,
    );
    if (result.problem !== null) throw new Error(result.problem);
    if (!form.structureId) throw new Error("Choose a pay scale.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.effectiveFrom)) throw new Error("Choose the date it starts from.");
    return {
      structureId: form.structureId,
      effectiveFrom: form.effectiveFrom,
      note: form.note.trim() || null,
      values: result.values,
    };
  };
  const failed = (fallback: string) => (mutationError: Error) =>
    setError(mutationError instanceof ApiError ? salaryMessage(mutationError, fallback) : mutationError.message);

  const previewMutation = useMutation({
    mutationFn: (salary: EmployeeSalary) =>
      previewSalary(branchId, employeeId, inputOf(salary), accessToken, requireCsrf()),
    onSuccess: (response) => {
      setError(null);
      setPreview(response.data);
    },
    onError: failed("The preview could not be made."),
  });
  const saveMutation = useMutation({
    mutationFn: (salary: EmployeeSalary) =>
      assignSalary(branchId, employeeId, inputOf(salary), accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setError(null);
      setForm(null);
      setPreview(null);
      setNotice(`Saved: ${response.data.current?.payScaleName ?? "pay scale"} from ${response.data.date}.`);
      await refresh();
    },
    onError: failed("The salary could not be saved."),
  });
  const deleteMutation = useMutation({
    mutationFn: (assignmentId: string) => deleteAssignment(branchId, assignmentId, accessToken, requireCsrf()),
    onSuccess: async () => {
      setError(null);
      setNotice("Deleted.");
      await refresh();
    },
    onError: failed("The salary could not be deleted."),
  });

  const renderForm = (salary: EmployeeSalary) => {
    if (!form) return null;
    const activeScales = salary.payScales.filter((scale) => scale.status === "ACTIVE");
    const activeComponents = salary.components.filter((component) => component.status === "ACTIVE");
    const busy = previewMutation.isPending || saveMutation.isPending;
    const change = (next: Partial<NonNullable<typeof form>>) => {
      setForm({ ...form, ...next });
      setPreview(null);
    };
    return (
      <form
        className="space-y-4 border border-border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate(salary);
        }}
      >
        <p className="font-medium">Give a pay scale</p>
        <div className="grid gap-4 md:grid-cols-3">
          <Field id="assign-scale" label="Pay scale">
            <select
              className={selectClassName}
              id="assign-scale"
              onChange={(event) => change({ structureId: event.target.value })}
              value={form.structureId}
            >
              <option value="">Choose</option>
              {activeScales.map((scale) => (
                <option key={scale.id} value={scale.id}>
                  {scale.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="assign-from" label="From">
            <Input
              id="assign-from"
              min={salary.employee.joiningDate ?? undefined}
              onChange={(event) => change({ effectiveFrom: event.target.value })}
              type="date"
              value={form.effectiveFrom}
            />
          </Field>
          <Field id="assign-note" label="Note (optional)">
            <Input
              id="assign-note"
              maxLength={300}
              onChange={(event) => change({ note: event.target.value })}
              placeholder="Annual increment"
              value={form.note}
            />
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Own values (leave empty to use the pay scale)</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeComponents.map((component) => (
              <Field id={`own-${component.id}`} key={component.id} label={`${component.name} (${kindLabel(component)})`}>
                <Input
                  id={`own-${component.id}`}
                  inputMode="decimal"
                  onChange={(event) => change({ own: { ...form.own, [component.id]: event.target.value } })}
                  placeholder={component.calculation === "FIXED" ? "Taka" : "Percent"}
                  value={form.own[component.id] ?? ""}
                />
              </Field>
            ))}
          </div>
        </div>
        {preview ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              Preview: {preview.payScaleName} on {preview.date}
            </p>
            <Breakdown lines={preview.lines} totals={preview.totals} />
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => previewMutation.mutate(salary)} type="button" variant="outline">
            Preview
          </Button>
          <Button disabled={busy} type="submit">
            Save
          </Button>
          <Button
            onClick={() => {
              setForm(null);
              setPreview(null);
              setError(null);
            }}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The same date again replaces that salary. A later pay scale raise reaches this employee too, except for
          components with an own value.
        </p>
      </form>
    );
  };

  const renderSalary = (salary: EmployeeSalary) => {
    const { employee, current } = salary;
    const editable = can("payroll.update") && employee.status === "ACTIVE";
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-lg font-medium">
              {employee.fullName} <span className="text-sm font-normal text-muted-foreground">({employee.employeeNo})</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {[employee.designationName, employee.departmentName].filter(Boolean).join(" · ") || "—"}
              {employee.joiningDate ? ` · joined ${employee.joiningDate}` : ""}
              {employee.status === "ACTIVE" ? "" : " · inactive"}
            </p>
          </div>
          <div className="flex gap-2">
            {editable && !form ? (
              <Button
                onClick={() => {
                  setNotice(null);
                  setForm({
                    structureId: current?.payScaleId ?? "",
                    effectiveFrom: salary.date,
                    note: "",
                    own: {},
                  });
                }}
                size="sm"
                type="button"
              >
                Give a pay scale
              </Button>
            ) : null}
            <Button onClick={onClose} size="sm" type="button" variant="outline">
              Close
            </Button>
          </div>
        </div>
        {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
        {error ? <ErrorState description={error} title="Not done" /> : null}
        {renderForm(salary)}
        {current ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              On {salary.date}: {current.payScaleName}, from {current.effectiveFrom}
            </p>
            <Breakdown lines={salary.lines} totals={current.totals} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No salary on {salary.date}.</p>
        )}
        <EmployeePayslips accessToken={accessToken} branchId={branchId} employeeId={employeeId} />
        <div className="space-y-2">
          <p className="font-medium">History</p>
          {salary.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pay scale given yet.</p>
          ) : (
            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">From</th>
                    <th className="px-3 py-2">Pay scale</th>
                    <th className="px-3 py-2">Own values</th>
                    <th className="px-3 py-2">Note</th>
                    <th className="px-3 py-2">Set by</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {salary.history.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-3 py-2">{entry.effectiveFrom}</td>
                      <td className="px-3 py-2">{entry.payScaleName}</td>
                      <td className="px-3 py-2">
                        {entry.ownValues.length === 0
                          ? "—"
                          : entry.ownValues.map((own) => `${own.componentName}: ${own.text}`).join(", ")}
                      </td>
                      <td className="px-3 py-2">{entry.note ?? "—"}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {entry.createdByName ?? "—"}, {entry.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {can("payroll.update") ? (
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
      {salaryQuery.isPending ? <LoadingState label="Loading salary" /> : null}
      {salaryQuery.isError ? (
        <ErrorState description={salaryMessage(salaryQuery.error, "Please try again.")} title="Salary could not be loaded" />
      ) : null}
      {salaryQuery.data ? renderSalary(salaryQuery.data.data) : null}
    </div>
  );
};

export { EmployeeSalaryPanel };
