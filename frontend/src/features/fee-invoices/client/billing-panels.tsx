"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { taka } from "@/features/fees/types/fee.types";
import { queryKeys } from "@/lib/client/query-keys";
import { type BillPlan, type BillRunResult, type BillSetup, monthName } from "../types/fee-invoice.types";
import { BillPlanTable } from "./bill-plan-table";
import { createMonthly, createOneTime, previewMonthly, previewOneTime } from "./fee-invoice-api";

type PanelProps = Readonly<{
  accessToken: string;
  branchId: string;
  setup: BillSetup;
  requireCsrf: () => string;
}>;

const thisMonth = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()).slice(0, 7);
const today = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const doneText = (result: BillRunResult): string =>
  result.created === 0
    ? "No bill was made."
    : `${result.created} bill(s) made, ${taka(result.total)} taka in all (${result.first} to ${result.last})${result.skipped > 0 ? `; ${result.skipped} skipped because they were billed in the meantime` : ""}.`;

// Monthly bills: choose the month and a class (or all), preview, then make.
const MonthlyBillingPanel = ({ accessToken, branchId, setup, requireCsrf }: PanelProps) => {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(thisMonth);
  const [classId, setClassId] = useState("");
  const [plan, setPlan] = useState<BillPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const input = { month, ...(classId ? { classId } : {}) };

  const previewMutation = useMutation({
    mutationFn: () => previewMonthly(branchId, input, accessToken, requireCsrf()),
    onSuccess: (response) => {
      setPlan(response.data);
      setError(null);
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The bills could not be previewed.")),
  });
  const createMutation = useMutation({
    mutationFn: () => createMonthly(branchId, input, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setNotice(doneText(response.data));
      setPlan(null);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.feeInvoices.all(branchId) });
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The bills could not be made.")),
  });

  const reset = () => {
    setPlan(null);
    setNotice(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Each active student of {setup.academicYear.name} gets one bill for the month with the monthly fees of their
        class, less approved discounts. The bill is due on the 10th. Running it again only bills students left out.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="bill-month" label="Month">
          <Input
            id="bill-month"
            onChange={(event) => {
              setMonth(event.target.value);
              reset();
            }}
            type="month"
            value={month}
          />
        </Field>
        <Field id="bill-class" label="Class">
          <select
            className={selectClassName}
            id="bill-class"
            onChange={(event) => {
              setClassId(event.target.value);
              reset();
            }}
            value={classId}
          >
            <option value="">All classes</option>
            {setup.classes.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex items-end">
          <Button
            disabled={!/^\d{4}-\d{2}$/.test(month) || previewMutation.isPending}
            onClick={() => {
              setNotice(null);
              previewMutation.mutate();
            }}
            type="button"
            variant="outline"
          >
            Preview bills
          </Button>
        </div>
      </div>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {plan ? (
        <div className="space-y-3">
          <BillPlanTable plan={plan} />
          <Button
            disabled={plan.summary.toBill === 0 || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            type="button"
          >
            {plan.summary.toBill === 0
              ? "Nothing to bill"
              : `Make ${plan.summary.toBill} bill(s) for ${monthName(month)}`}
          </Button>
        </div>
      ) : null}
    </div>
  );
};

// One-time bills: a title, the one-time heads, a class, then pick students.
const OneTimeBillingPanel = ({ accessToken, branchId, setup, requireCsrf }: PanelProps) => {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [headIds, setHeadIds] = useState<string[]>([]);
  const [classId, setClassId] = useState("");
  const [dueDate, setDueDate] = useState(today);
  const [plan, setPlan] = useState<BillPlan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const base = { title: title.trim(), headIds, dueDate, classId };

  const previewMutation = useMutation({
    mutationFn: () => previewOneTime(branchId, base, accessToken, requireCsrf()),
    onSuccess: (response) => {
      setPlan(response.data);
      setSelected(
        new Set(response.data.rows.filter((row) => row.status === "NEW").map((row) => row.student.studentId)),
      );
      setError(null);
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The bills could not be previewed.")),
  });
  const createMutation = useMutation({
    mutationFn: () =>
      createOneTime(branchId, { ...base, studentIds: [...selected] }, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setNotice(doneText(response.data));
      setPlan(null);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.feeInvoices.all(branchId) });
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The bills could not be made.")),
  });

  const reset = () => {
    setPlan(null);
    setNotice(null);
    setError(null);
  };
  const ready = title.trim().length >= 3 && headIds.length > 0 && classId !== "" && /^\d{4}-\d{2}-\d{2}$/.test(dueDate);
  const toggle = (studentId: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  const selectedTotal = plan
    ? plan.rows.filter((row) => selected.has(row.student.studentId)).reduce((sum, row) => sum + row.total, 0)
    : 0;

  if (setup.oneTimeHeads.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        There is no active one-time fee head. Add one (for example Admission fee) in Fees → Fee setup → Fee heads.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        For admission, session or exam fees. Give the bills a title (for example &quot;1st semester exam fee 2026&quot;);
        a student gets only one bill with the same title. Amounts are the fee list rates of today.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <Field id="one-time-title" label="Title">
            <Input
              id="one-time-title"
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
                reset();
              }}
              value={title}
            />
          </Field>
        </div>
        <Field id="one-time-due" label="Due date">
          <Input
            id="one-time-due"
            onChange={(event) => {
              setDueDate(event.target.value);
              reset();
            }}
            type="date"
            value={dueDate}
          />
        </Field>
        <Field id="one-time-class" label="Class">
          <select
            className={selectClassName}
            id="one-time-class"
            onChange={(event) => {
              setClassId(event.target.value);
              reset();
            }}
            value={classId}
          >
            <option value="">Choose a class</option>
            {setup.classes.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="space-y-2 text-sm md:col-span-2">
          <legend className="font-medium">Fee heads</legend>
          <div className="flex flex-wrap gap-4">
            {setup.oneTimeHeads.map((head) => (
              <label className="flex items-center gap-2" key={head.id}>
                <input
                  checked={headIds.includes(head.id)}
                  onChange={(event) => {
                    setHeadIds(
                      event.target.checked ? [...headIds, head.id] : headIds.filter((id) => id !== head.id),
                    );
                    reset();
                  }}
                  type="checkbox"
                />
                {head.name}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <Button
        disabled={!ready || previewMutation.isPending}
        onClick={() => {
          setNotice(null);
          previewMutation.mutate();
        }}
        type="button"
        variant="outline"
      >
        Preview bills
      </Button>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {plan ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Untick the students who should not get this bill.</p>
          <BillPlanTable onToggle={toggle} plan={plan} selected={selected} />
          <Button
            disabled={selected.size === 0 || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            type="button"
          >
            {selected.size === 0 ? "Nothing to bill" : `Make ${selected.size} bill(s), ${taka(selectedTotal)} taka`}
          </Button>
        </div>
      ) : null}
    </div>
  );
};

export { MonthlyBillingPanel, OneTimeBillingPanel };
