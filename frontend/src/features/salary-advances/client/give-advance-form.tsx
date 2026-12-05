"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getOverview } from "@/features/employee-salaries/client/employee-salary-api";
import { methodLabels } from "@/features/fee-payments/types/fee-payment.types";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type AdvanceDetail,
  type AdvancePreview,
  type GiveForm,
  giveInput,
  heavyShare,
  monthAfter,
  monthLabel,
  type PaymentMethod,
} from "../types/salary-advance.types";
import { giveAdvance, previewAdvance } from "./salary-advance-api";

// Giving an advance (Payroll step 3): who, how much, how many monthly
// instalments from which month, with a preview of the instalments.

const GiveAdvanceForm = ({
  accessToken,
  requireCsrf,
  branchId,
  today,
  onDone,
  onCancel,
}: Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  branchId: string;
  today: string;
  onDone: (advance: AdvanceDetail) => void;
  onCancel: () => void;
}>) => {
  const [form, setForm] = useState<GiveForm>({
    employeeId: "",
    amount: "",
    givenOn: today,
    method: "CASH",
    reference: "",
    reason: "",
    instalmentCount: "3",
    firstMonth: monthAfter(today),
  });
  const [preview, setPreview] = useState<AdvancePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Active employees with their salary on the day, from the employee salaries list.
  const employeesQuery = useQuery({
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(form.givenOn),
    queryKey: queryKeys.employeeSalaries.overview(branchId, form.givenOn),
    queryFn: () => getOverview(branchId, form.givenOn, accessToken),
  });
  const employees = (employeesQuery.data?.data.rows ?? []).filter((row) => row.employee.status === "ACTIVE");

  const change = (next: Partial<GiveForm>) => {
    setForm({ ...form, ...next });
    setPreview(null);
  };
  const failed = (fallback: string) => (mutationError: Error) =>
    setError(mutationError instanceof ApiError ? salaryMessage(mutationError, fallback) : mutationError.message);
  const body = () => {
    const result = giveInput(form);
    if (result.problem !== null) throw new Error(result.problem);
    return result.input;
  };

  const previewMutation = useMutation({
    mutationFn: () => previewAdvance(branchId, body(), accessToken, requireCsrf()),
    onSuccess: (response) => {
      setError(null);
      setPreview(response.data);
    },
    onError: failed("The preview could not be made."),
  });
  const giveMutation = useMutation({
    mutationFn: () => giveAdvance(branchId, body(), accessToken, requireCsrf()),
    onSuccess: (response) => {
      setError(null);
      onDone(response.data);
    },
    onError: failed("The advance could not be given."),
  });
  const busy = previewMutation.isPending || giveMutation.isPending;

  return (
    <form
      className="space-y-4 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        giveMutation.mutate();
      }}
    >
      <p className="font-medium">Give an advance</p>
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="advance-employee" label="Employee">
          <select
            className={selectClassName}
            id="advance-employee"
            onChange={(event) => change({ employeeId: event.target.value })}
            value={form.employeeId}
          >
            <option value="">Choose</option>
            {employees.map((row) => (
              <option disabled={row.current === null} key={row.employee.id} value={row.employee.id}>
                {row.employee.employeeNo} · {row.employee.fullName}
                {row.current ? ` (net ${taka(row.current.totals.net)})` : " (no salary)"}
              </option>
            ))}
          </select>
        </Field>
        <Field id="advance-amount" label="Amount (taka)">
          <Input
            id="advance-amount"
            inputMode="decimal"
            onChange={(event) => change({ amount: event.target.value })}
            value={form.amount}
          />
        </Field>
        <Field id="advance-given" label="Given on">
          <Input
            id="advance-given"
            onChange={(event) =>
              change({
                givenOn: event.target.value,
                ...(event.target.value ? { firstMonth: monthAfter(event.target.value) } : {}),
              })
            }
            type="date"
            value={form.givenOn}
          />
        </Field>
        <Field id="advance-method" label="Paid by">
          <select
            className={selectClassName}
            id="advance-method"
            onChange={(event) => change({ method: event.target.value as PaymentMethod })}
            value={form.method}
          >
            {(Object.keys(methodLabels) as PaymentMethod[]).map((method) => (
              <option key={method} value={method}>
                {methodLabels[method]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="advance-reference" label="Reference (optional)">
          <Input
            id="advance-reference"
            maxLength={100}
            onChange={(event) => change({ reference: event.target.value })}
            value={form.reference}
          />
        </Field>
        <Field id="advance-count" label="Monthly instalments (1–36)">
          <Input
            id="advance-count"
            inputMode="numeric"
            onChange={(event) => change({ instalmentCount: event.target.value })}
            value={form.instalmentCount}
          />
        </Field>
        <Field id="advance-first" label="First instalment month">
          <Input
            id="advance-first"
            onChange={(event) => change({ firstMonth: event.target.value })}
            type="month"
            value={form.firstMonth}
          />
        </Field>
      </div>
      <Field id="advance-reason" label="Reason">
        <Input
          id="advance-reason"
          maxLength={500}
          onChange={(event) => change({ reason: event.target.value })}
          placeholder="Medical treatment"
          value={form.reason}
        />
      </Field>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {preview ? (
        <div className="space-y-2 text-sm">
          <p>
            {preview.employee.fullName}: {taka(preview.amount)} taka in {preview.instalments.length} instalment(s). Net
            salary {taka(preview.netSalary)} taka; the largest instalment is {preview.share}% of it.
          </p>
          {heavyShare(preview.share) ? (
            <p className="border border-amber-300 bg-amber-50 p-2 text-amber-900">
              More than half of the net salary goes to the instalment. Consider more instalments.
            </p>
          ) : null}
          <p className="text-muted-foreground">
            {preview.instalments.map((row) => `${monthLabel(row.month)}: ${taka(row.amount)}`).join(" · ")}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => previewMutation.mutate()} type="button" variant="outline">
          Preview
        </Button>
        <Button disabled={busy} type="submit">
          Give the advance
        </Button>
        <Button onClick={onCancel} type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </form>
  );
};

export { GiveAdvanceForm };
