"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchStudents } from "@/features/fee-discounts/client/fee-discount-api";
import type { DiscountStudent } from "@/features/fee-discounts/types/fee-discount.types";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { taka } from "@/features/fees/types/fee.types";
import { printReport } from "@/features/results/client/result-report-panel";
import { queryKeys } from "@/lib/client/query-keys";
import {
  amountInWords,
  type DueBill,
  methodLabels,
  type PaymentMethod,
  type Receipt,
  receiptHtml,
  spread,
} from "../types/fee-payment.types";
import { addFine, collectPayment, getStudentDues } from "./fee-payment-api";

type Props = Readonly<{
  accessToken: string;
  branchId: string;
  requireCsrf: () => string;
  can: (code: string) => boolean;
}>;

const today = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const amountPattern = /^\d{1,8}(?:\.\d{1,2})?$/;

// A fine typed in under a bill (fees.approve).
const FineForm = ({
  bill,
  onSave,
  onClose,
  busy,
}: Readonly<{
  bill: DueBill;
  onSave: (amount: number, reason: string) => void;
  onClose: () => void;
  busy: boolean;
}>) => {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("Paid after the due date");
  const ok = amountPattern.test(amount.trim()) && Number(amount) > 0 && reason.trim().length >= 3;
  return (
    <form
      className="flex flex-wrap items-end gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (ok) onSave(Number(amount), reason.trim());
      }}
    >
      <Field id={`fine-${bill.id}`} label={`Fine on ${bill.invoiceNo} (taka)`}>
        <Input className="w-28" id={`fine-${bill.id}`} inputMode="decimal" onChange={(event) => setAmount(event.target.value)} value={amount} />
      </Field>
      <div className="min-w-64 flex-1">
        <Field id={`fine-reason-${bill.id}`} label="Reason (kept on record)">
          <Input id={`fine-reason-${bill.id}`} maxLength={500} onChange={(event) => setReason(event.target.value)} value={reason} />
        </Field>
      </div>
      <Button disabled={!ok || busy} size="sm" type="submit">
        Add fine
      </Button>
      <Button onClick={onClose} size="sm" type="button" variant="outline">
        Close
      </Button>
    </form>
  );
};

// Taking money from a student: find them, tick the bills, enter the amount.
const CollectPanel = ({ accessToken, branchId, requireCsrf, can }: Props) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [student, setStudent] = useState<DiscountStudent | null>(null);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [notes, setNotes] = useState("");
  const [formKey, setFormKey] = useState(() => crypto.randomUUID());
  const [fineFor, setFineFor] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const term = search.trim();

  const studentsQuery = useQuery({
    enabled: student === null && term.length >= 2,
    queryKey: queryKeys.feeDiscounts.students(branchId, term),
    queryFn: () => searchStudents(branchId, term, accessToken),
  });
  const duesQuery = useQuery({
    enabled: student !== null,
    queryKey: queryKeys.feePayments.dues(branchId, student?.id ?? ""),
    queryFn: () => getStudentDues(branchId, student?.id ?? "", accessToken),
  });
  const bills = duesQuery.data?.data.bills ?? [];
  const chosen = bills.filter((bill) => !unticked.has(bill.id));
  const chosenDue = chosen.reduce((sum, bill) => sum + Math.round(bill.balance * 100), 0) / 100;
  const amountText = amount ?? (chosenDue > 0 ? String(chosenDue) : "");
  const amountValue = amountPattern.test(amountText.trim()) ? Number(amountText) : Number.NaN;
  const preview = Number.isFinite(amountValue) ? spread(chosen, amountValue) : new Map<string, number>();

  const problem = (() => {
    if (chosen.length === 0) return "Tick at least one bill.";
    if (!Number.isFinite(amountValue) || amountValue <= 0) return "Enter the amount received.";
    if (Math.round(amountValue * 100) > Math.round(chosenDue * 100)) {
      return `The amount is more than the ${taka(chosenDue)} taka due on the ticked bills.`;
    }
    if (method !== "CASH" && reference.trim().length === 0) return "Enter the bank slip, cheque or transaction number.";
    return null;
  })();

  const refreshDues = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.feePayments.all(branchId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.feeInvoices.all(branchId) }),
    ]);

  const collectMutation = useMutation({
    mutationFn: () =>
      collectPayment(
        branchId,
        {
          studentId: student?.id ?? "",
          invoiceIds: chosen.map((bill) => bill.id),
          amount: amountValue,
          method,
          reference: reference.trim() || null,
          paidOn,
          notes: notes.trim() || null,
          idempotencyKey: formKey,
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setReceipt(response.data);
      setError(null);
      setFormKey(crypto.randomUUID());
      await refreshDues();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The payment could not be saved.")),
  });
  const fineMutation = useMutation({
    mutationFn: (input: { invoiceId: string; amount: number; reason: string }) =>
      addFine(branchId, input.invoiceId, input.amount, input.reason, accessToken, requireCsrf()),
    onSuccess: async () => {
      setFineFor(null);
      setAmount(null);
      setError(null);
      await refreshDues();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The fine could not be added.")),
  });

  const startOver = () => {
    setStudent(null);
    setSearch("");
    setUnticked(new Set());
    setAmount(null);
    setMethod("CASH");
    setReference("");
    setPaidOn(today());
    setNotes("");
    setReceipt(null);
    setError(null);
    setFineFor(null);
  };

  if (receipt) {
    return (
      <div className="space-y-3 border border-border bg-card p-4 text-sm">
        <p className="font-medium text-green-700">
          {receipt.duplicate ? "This payment was saved already: " : "Payment saved: "}receipt {receipt.receiptNo}, {taka(receipt.amount)} taka
          from {receipt.student.name}.
        </p>
        <p className="text-muted-foreground">{amountInWords(receipt.amount)}</p>
        <ul className="list-disc pl-5">
          {receipt.allocations.map((entry) => (
            <li key={entry.invoiceId}>
              {entry.invoiceNo} ({entry.title}): {taka(entry.amount)} paid, {taka(entry.balanceNow)} still due
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button onClick={() => printReport(receiptHtml(receipt))} type="button">
            Print receipt
          </Button>
          <Button
            onClick={() => {
              setReceipt(null);
              setAmount(null);
              setReference("");
              setNotes("");
            }}
            type="button"
            variant="outline"
          >
            Another payment from {receipt.student.name}
          </Button>
          <Button onClick={startOver} type="button" variant="outline">
            Next student
          </Button>
        </div>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="max-w-xl space-y-2">
        <Field id="collect-student" label="Student (name, student ID or admission number)">
          <Input
            id="collect-student"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Type at least 2 letters"
            value={search}
          />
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          {student.name} ({student.studentNumber}){student.className ? ` — ${student.className}` : ""}
          {student.rollNumber ? `, roll ${student.rollNumber}` : ""}
        </p>
        <Button onClick={startOver} size="sm" type="button" variant="outline">
          Choose another student
        </Button>
      </div>
      {duesQuery.isPending ? <LoadingState label="Loading dues" /> : null}
      {duesQuery.isError ? (
        <ErrorState description={feeMessage(duesQuery.error, "Please try again.")} title="Dues could not be loaded" />
      ) : null}
      {duesQuery.data && bills.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing is due. Make the bill first in Fees → Bills.</p>
      ) : null}
      {bills.length > 0 ? (
        <>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Pay</th>
                  <th className="px-3 py-2">Bill no.</th>
                  <th className="px-3 py-2">For</th>
                  <th className="px-3 py-2">Due</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                  <th className="px-3 py-2 text-right">This payment</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bills.map((bill) => (
                  <Fragment key={bill.id}>
                    <tr>
                      <td className="px-3 py-2">
                        <input
                          aria-label={`Pay ${bill.invoiceNo}`}
                          checked={!unticked.has(bill.id)}
                          onChange={() => {
                            const next = new Set(unticked);
                            if (next.has(bill.id)) next.delete(bill.id);
                            else next.add(bill.id);
                            setUnticked(next);
                            setAmount(null);
                          }}
                          type="checkbox"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{bill.invoiceNo}</td>
                      <td className="px-3 py-2">{bill.title}</td>
                      <td className={`px-3 py-2 ${bill.overdue ? "text-destructive" : ""}`}>
                        {bill.dueDate ?? "—"}
                        {bill.overdue ? " (overdue)" : ""}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {taka(bill.total)}
                        {bill.fineTotal > 0 ? <span className="block text-xs text-muted-foreground">fine {taka(bill.fineTotal)}</span> : null}
                      </td>
                      <td className="px-3 py-2 text-right">{taka(bill.paidTotal)}</td>
                      <td className="px-3 py-2 text-right font-medium">{taka(bill.balance)}</td>
                      <td className="px-3 py-2 text-right">{preview.get(bill.id) ? taka(preview.get(bill.id) ?? 0) : "—"}</td>
                      <td className="px-3 py-2 text-right">
                        {can("fees.approve") ? (
                          <Button onClick={() => setFineFor(bill.id)} size="sm" type="button" variant="outline">
                            Fine
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                    {fineFor === bill.id ? (
                      <tr>
                        <td className="bg-muted/30" colSpan={9}>
                          <FineForm
                            bill={bill}
                            busy={fineMutation.isPending}
                            onClose={() => setFineFor(null)}
                            onSave={(fine, reason) => fineMutation.mutate({ invoiceId: bill.id, amount: fine, reason })}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm">
            Due on the ticked bills: <span className="font-medium">{taka(chosenDue)} taka</span> (of{" "}
            {taka(duesQuery.data?.data.totalDue ?? 0)} in all). Money goes to the oldest bill first.
          </p>
          <form
            className="grid gap-4 border border-border bg-card p-4 md:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!problem) collectMutation.mutate();
            }}
          >
            <Field id="collect-amount" label="Amount received (taka)">
              <Input id="collect-amount" inputMode="decimal" onChange={(event) => setAmount(event.target.value)} value={amountText} />
            </Field>
            <Field id="collect-method" label="Paid by">
              <select
                className={selectClassName}
                id="collect-method"
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                value={method}
              >
                {(Object.keys(methodLabels) as PaymentMethod[]).map((value) => (
                  <option key={value} value={value}>
                    {methodLabels[value]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="collect-reference" label={method === "CASH" ? "Reference (optional)" : "Slip / cheque / transaction no."}>
              <Input id="collect-reference" maxLength={100} onChange={(event) => setReference(event.target.value)} value={reference} />
            </Field>
            <Field id="collect-date" label="Date received">
              <Input id="collect-date" max={today()} onChange={(event) => setPaidOn(event.target.value)} type="date" value={paidOn} />
            </Field>
            <div className="md:col-span-2">
              <Field id="collect-notes" label="Note (optional)">
                <Input id="collect-notes" maxLength={500} onChange={(event) => setNotes(event.target.value)} value={notes} />
              </Field>
            </div>
            {Number.isFinite(amountValue) && amountValue > 0 ? (
              <p className="text-sm text-muted-foreground md:col-span-3">{amountInWords(amountValue)}</p>
            ) : null}
            {problem ? <p className="text-sm text-destructive md:col-span-3">{problem}</p> : null}
            <div className="md:col-span-3">
              <Button disabled={problem !== null || collectMutation.isPending} type="submit">
                {Number.isFinite(amountValue) && amountValue > 0 ? `Receive ${taka(amountValue)} taka` : "Receive"}
              </Button>
            </div>
          </form>
        </>
      ) : null}
      {error ? <ErrorState description={error} title="Not saved" /> : null}
    </div>
  );
};

export { CollectPanel };
