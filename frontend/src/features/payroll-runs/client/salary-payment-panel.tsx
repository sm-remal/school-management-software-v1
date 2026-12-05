"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { methodLabels } from "@/features/fee-payments/types/fee-payment.types";
import { printReport } from "@/features/results/client/result-report-panel";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import {
  type ItemView,
  type PaymentMethod,
  paidText,
  payslipsHtml,
  type RunDetail,
  unpaid,
} from "../types/payroll-run.types";
import { paySalaries, reversePayment } from "./payroll-run-api";

// Payroll step 6: once Head Office approves, the branch records salaries as
// paid (each employee's whole net), reverses a wrong record, and prints
// payslips.

const PaymentForm = ({
  count,
  total,
  today,
  busy,
  onPay,
}: Readonly<{
  count: number;
  total: number;
  today: string;
  busy: boolean;
  onPay: (details: { method: PaymentMethod; paidOn: string; reference: string | null }) => void;
}>) => {
  const [method, setMethod] = useState<PaymentMethod>("BANK");
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  return (
    <div className="space-y-3 border border-border bg-card p-4">
      <p className="font-medium">
        Record {count} salar{count === 1 ? "y" : "ies"} as paid: {taka(total)} taka
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="pay-method" label="Paid by">
          <select
            className={selectClassName}
            id="pay-method"
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            value={method}
          >
            {(Object.keys(methodLabels) as PaymentMethod[]).map((entry) => (
              <option key={entry} value={entry}>
                {methodLabels[entry]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="pay-on" label="Paid on">
          <Input id="pay-on" max={today} onChange={(event) => setPaidOn(event.target.value)} type="date" value={paidOn} />
        </Field>
        <Field id="pay-reference" label="Reference (optional)">
          <Input
            id="pay-reference"
            maxLength={100}
            onChange={(event) => setReference(event.target.value)}
            placeholder="Bank batch or cheque no."
            value={reference}
          />
        </Field>
      </div>
      <Button
        disabled={busy || count === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)}
        onClick={() => onPay({ method, paidOn, reference: reference.trim() || null })}
        type="button"
      >
        Record as paid
      </Button>
    </div>
  );
};

const SalaryPaymentPanel = ({
  accessToken,
  requireCsrf,
  branchId,
  detail,
  editable,
  today,
  onDone,
}: Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  branchId: string;
  detail: RunDetail;
  editable: boolean;
  today: string;
  onDone: (message: string) => Promise<void>;
}>) => {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [paying, setPaying] = useState(false);
  const [reversing, setReversing] = useState<ItemView | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const due = detail.items.filter(unpaid);
  const chosen = ticked.size > 0 ? due.filter((item) => ticked.has(item.id)) : due;
  const chosenTotal = chosen.reduce((sum, item) => sum + Math.round(item.netSalary * 100), 0) / 100;
  const paidCount = detail.items.filter((item) => item.payment).length;

  const payMutation = useMutation({
    mutationFn: (details: { method: PaymentMethod; paidOn: string; reference: string | null }) =>
      paySalaries(
        branchId,
        detail.month,
        { itemIds: ticked.size > 0 ? chosen.map((item) => item.id) : null, ...details },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setError(null);
      setPaying(false);
      setTicked(new Set());
      await onDone(
        `${response.data.paid} salar${response.data.paid === 1 ? "y" : "ies"} recorded as paid (${taka(response.data.total)} taka). The payroll is now ${response.data.runStatus.toLowerCase()}.`,
      );
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The payment could not be recorded.")),
  });
  const reverseMutation = useMutation({
    mutationFn: (item: ItemView) =>
      reversePayment(branchId, item.payment?.id ?? "", reason.trim(), accessToken, requireCsrf()),
    onSuccess: async (response, item) => {
      setError(null);
      setReversing(null);
      setReason("");
      await onDone(
        `The payment to ${item.employee.fullName} was reversed. The payroll is now ${response.data.runStatus.toLowerCase()}.`,
      );
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The payment could not be reversed.")),
  });

  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTicked(next);
  };
  const printSlips = (items: readonly ItemView[]) => printReport(payslipsHtml(detail.heading, detail.month, items));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          Payments: {paidCount} of {detail.items.length} paid
          {due.length > 0 ? `, ${due.length} still to pay` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => printSlips(detail.items)} type="button" variant="outline">
            Print all payslips
          </Button>
          {editable && due.length > 0 && !paying ? (
            <Button
              onClick={() => {
                setError(null);
                setPaying(true);
              }}
              type="button"
            >
              {ticked.size > 0 ? `Pay ticked (${chosen.length})` : `Pay everyone unpaid (${due.length})`}
            </Button>
          ) : null}
        </div>
      </div>
      {paying ? (
        <div className="space-y-2">
          <PaymentForm
            busy={payMutation.isPending}
            count={chosen.length}
            onPay={(details) => payMutation.mutate(details)}
            today={today}
            total={chosenTotal}
          />
          <Button onClick={() => setPaying(false)} size="sm" type="button" variant="outline">
            Cancel
          </Button>
        </div>
      ) : null}
      {reversing ? (
        <form
          className="space-y-3 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim().length >= 3) reverseMutation.mutate(reversing);
          }}
        >
          <p className="font-medium">
            Reverse the payment to {reversing.employee.fullName} ({taka(reversing.payment?.amount ?? 0)} taka)
          </p>
          <p className="text-sm text-muted-foreground">
            Use this for a wrong record. The record is kept as reversed, and the salary shows as unpaid again.
          </p>
          <Field id="reverse-reason" label="Reason">
            <Input id="reverse-reason" maxLength={500} onChange={(event) => setReason(event.target.value)} value={reason} />
          </Field>
          <div className="flex gap-2">
            <Button disabled={reason.trim().length < 3 || reverseMutation.isPending} type="submit" variant="destructive">
              Reverse
            </Button>
            <Button onClick={() => setReversing(null)} type="button" variant="outline">
              Back
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              {editable ? <th className="px-3 py-2" /> : null}
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2 text-right">Net</th>
              <th className="px-3 py-2">Paid</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {detail.items.map((item) => (
              <tr key={item.id}>
                {editable ? (
                  <td className="px-3 py-2">
                    {unpaid(item) ? (
                      <input
                        aria-label={`Tick ${item.employee.fullName}`}
                        checked={ticked.has(item.id)}
                        onChange={() => toggle(item.id)}
                        type="checkbox"
                      />
                    ) : null}
                  </td>
                ) : null}
                <td className="px-3 py-2">
                  {item.employee.fullName}
                  <span className="block text-xs text-muted-foreground">{item.employee.employeeNo}</span>
                </td>
                <td className="px-3 py-2 text-right font-medium">{taka(item.netSalary)}</td>
                <td className="px-3 py-2">
                  {paidText(item) || <span className="text-amber-700">Not paid</span>}
                  {item.payment?.paidByName ? (
                    <span className="block text-xs text-muted-foreground">by {item.payment.paidByName}</span>
                  ) : null}
                </td>
                <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">
                  <Button onClick={() => printSlips([item])} size="sm" type="button" variant="outline">
                    Payslip
                  </Button>
                  {editable && item.payment && !reversing ? (
                    <Button
                      onClick={() => {
                        setError(null);
                        setReason("");
                        setReversing(item);
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Reverse
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export { SalaryPaymentPanel };
