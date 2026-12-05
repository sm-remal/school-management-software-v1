"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { taka } from "@/features/fees/types/fee.types";
import { queryKeys } from "@/lib/client/query-keys";
import {
  methodLabels,
  type Payment,
  type PaymentMethod,
  paymentTotals,
  type RefundInput,
  receiptHtml,
} from "../types/fee-payment.types";
import { getReceipt, listPayments, type PaymentFilter, refundPayment, reversePayment } from "./fee-payment-api";
import { printLater } from "./print-later";

const today = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

type Props = Readonly<{
  accessToken: string;
  branchId: string;
  can: (code: string) => boolean;
  requireCsrf: () => string;
}>;

type Mode = "reverse" | "refund";

// Reverse (a wrong entry) or refund (money given back) a whole receipt. Shows
// how much each bill gets back before the user confirms.
const UndoForm = ({
  busy,
  mode,
  onClose,
  onSave,
  payment,
}: Readonly<{
  busy: boolean;
  mode: Mode;
  onClose: () => void;
  onSave: (reason: string, refund: Omit<RefundInput, "reason"> | null) => void;
  payment: Payment;
}>) => {
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>(payment.method);
  const [reference, setReference] = useState("");
  const [refundedOn, setRefundedOn] = useState(today);
  const id = `${mode}-${payment.id}`;
  const needsReference = mode === "refund" && method !== "CASH";
  const ready = reason.trim().length >= 3 && (!needsReference || reference.trim().length > 0);

  return (
    <div className="space-y-3 bg-muted/40 p-3">
      <p className="text-sm">
        {mode === "reverse"
          ? `Reverse ${payment.receiptNo} as a wrong entry. The receipt stays on record, marked reversed.`
          : `Refund ${payment.receiptNo}: ${taka(payment.amount)} taka goes back to the payer. The receipt stays on record, marked refunded.`}
      </p>
      <ul className="text-xs text-muted-foreground">
        {payment.allocations.map((entry) => (
          <li key={entry.invoiceId}>
            {entry.invoiceNo} ({entry.title}) gets {taka(entry.amount)} taka back as balance
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <Field id={`${id}-reason`} label="Reason (kept on record)">
            <Input id={`${id}-reason`} maxLength={500} onChange={(event) => setReason(event.target.value)} value={reason} />
          </Field>
        </div>
        {mode === "refund" ? (
          <>
            <Field id={`${id}-method`} label="Given back by">
              <select
                className={selectClassName}
                id={`${id}-method`}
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
            {needsReference ? (
              <Field id={`${id}-reference`} label="Slip, cheque or transaction no.">
                <Input id={`${id}-reference`} maxLength={100} onChange={(event) => setReference(event.target.value)} value={reference} />
              </Field>
            ) : null}
            <Field id={`${id}-date`} label="Given back on">
              <Input id={`${id}-date`} max={today()} min={payment.paidOn} onChange={(event) => setRefundedOn(event.target.value)} type="date" value={refundedOn} />
            </Field>
          </>
        ) : null}
        <Button
          disabled={!ready || busy}
          onClick={() =>
            onSave(
              reason.trim(),
              mode === "refund" ? { method, reference: needsReference ? reference.trim() : null, refundedOn } : null,
            )
          }
          type="button"
          variant="destructive"
        >
          {mode === "reverse" ? "Reverse receipt" : "Refund receipt"}
        </Button>
        <Button disabled={busy} onClick={onClose} type="button" variant="outline">
          Close
        </Button>
      </div>
    </div>
  );
};

// Money received in a date range, with totals by method, receipt reprint, and
// reversing or refunding a receipt (fees.approve).
const PaymentsPanel = ({ accessToken, branchId, can, requireCsrf }: Props) => {
  const queryClient = useQueryClient();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; mode: Mode } | null>(null);
  const filter: PaymentFilter = {
    from: from || undefined,
    to: to || undefined,
    method: method || undefined,
    search: search.trim() || undefined,
  };
  const listQuery = useQuery({
    queryKey: queryKeys.feePayments.list(branchId, JSON.stringify(filter)),
    queryFn: () => listPayments(branchId, filter, accessToken),
  });
  const rows = listQuery.data?.data ?? [];
  const totals = paymentTotals(rows);
  const canUndo = can("fees.approve");

  const undoMutation = useMutation({
    mutationFn: (input: { payment: Payment; mode: Mode; reason: string; refund: Omit<RefundInput, "reason"> | null }) =>
      input.mode === "refund" && input.refund
        ? refundPayment(branchId, input.payment.id, { reason: input.reason, ...input.refund }, accessToken, requireCsrf())
        : reversePayment(branchId, input.payment.id, input.reason, accessToken, requireCsrf()),
    onSuccess: async (result) => {
      setOpen(null);
      setNotice(`${result.data.receiptNo} is ${result.data.status === "REFUNDED" ? "refunded" : "reversed"}. The bills owe the money again.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.feePayments.all(branchId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.feeInvoices.all(branchId) }),
      ]);
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The receipt could not be changed.")),
  });

  const reprint = (paymentId: string) => {
    setError(null);
    printLater(async () => receiptHtml((await getReceipt(branchId, paymentId, accessToken)).data)).catch(
      (printError: unknown) => setError(feeMessage(printError, "The receipt could not be printed.")),
    );
  };

  const openForm = (id: string, mode: Mode) => {
    setError(null);
    setNotice(null);
    setOpen({ id, mode });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="payments-from" label="From">
          <Input id="payments-from" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
        </Field>
        <Field id="payments-to" label="To">
          <Input id="payments-to" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
        </Field>
        <Field id="payments-method" label="Paid by">
          <select
            className={selectClassName}
            id="payments-method"
            onChange={(event) => setMethod(event.target.value as PaymentMethod | "")}
            value={method}
          >
            <option value="">All</option>
            {(Object.keys(methodLabels) as PaymentMethod[]).map((value) => (
              <option key={value} value={value}>
                {methodLabels[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="payments-search" label="Search">
          <Input
            id="payments-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Receipt no., reference, name or ID"
            value={search}
          />
        </Field>
      </div>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p> : null}
      {listQuery.isPending ? <LoadingState label="Loading payments" /> : null}
      {listQuery.isError ? (
        <ErrorState description={feeMessage(listQuery.error, "Please try again.")} title="Payments could not be loaded" />
      ) : null}
      {listQuery.data && rows.length === 0 ? <EmptyState description="No money was received in these dates." title="No payments" /> : null}
      {rows.length > 0 ? (
        <>
          <div className="space-y-1 text-sm">
            <p>
              {totals.receivedCount} payment(s), <span className="font-medium">{taka(totals.received)} taka</span>
              {totals.byMethod.size > 0
                ? ` — ${[...totals.byMethod.entries()].map(([key, value]) => `${methodLabels[key]} ${taka(value)}`).join(", ")}`
                : ""}
            </p>
            {totals.reversedCount > 0 || totals.refundedCount > 0 ? (
              <p className="text-muted-foreground">
                Not counted above: {totals.reversedCount} reversed ({taka(totals.reversed)} taka), {totals.refundedCount}{" "}
                refunded ({taka(totals.refunded)} taka given back).
              </p>
            ) : null}
          </div>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Receipt no.</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Bills</th>
                  <th className="px-3 py-2">Paid by</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Received by</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => {
                  const live = row.status === "COMPLETED";
                  return (
                    <Fragment key={row.id}>
                      <tr className={live ? undefined : "text-muted-foreground"}>
                        <td className="px-3 py-2 font-mono text-xs">
                          <span className={live ? undefined : "line-through"}>{row.receiptNo}</span>
                          {row.reversal ? (
                            <span className="block font-sans font-medium text-destructive">
                              {row.reversal.kind === "REFUNDED"
                                ? `Refunded ${row.reversal.refundedOn ?? ""}`
                                : `Reversed ${row.reversal.at.slice(0, 10)}`}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">{row.paidOn}</td>
                        <td className="px-3 py-2">
                          {row.student.name}
                          <span className="block text-xs text-muted-foreground">{row.student.studentNumber}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">{row.allocations.map((entry) => entry.invoiceNo).join(", ")}</td>
                        <td className="px-3 py-2">
                          {methodLabels[row.method]}
                          {row.reference ? <span className="block text-xs text-muted-foreground">{row.reference}</span> : null}
                        </td>
                        <td className={`px-3 py-2 text-right font-medium ${live ? "" : "line-through"}`}>{taka(row.amount)}</td>
                        <td className="px-3 py-2">
                          {row.receivedByName ?? "—"}
                          {row.reversal ? (
                            <span className="block text-xs" title={row.reversal.reason}>
                              {row.reversal.kind === "REFUNDED" ? "refunded" : "reversed"} by {row.reversal.byName ?? "—"}: {row.reversal.reason}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            <Button onClick={() => reprint(row.id)} size="sm" type="button" variant="outline">
                              Receipt
                            </Button>
                            {canUndo && live ? (
                              <>
                                <Button onClick={() => openForm(row.id, "reverse")} size="sm" type="button" variant="outline">
                                  Reverse
                                </Button>
                                <Button onClick={() => openForm(row.id, "refund")} size="sm" type="button" variant="outline">
                                  Refund
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                      {open?.id === row.id && live ? (
                        <tr>
                          <td className="p-0" colSpan={8}>
                            <UndoForm
                              busy={undoMutation.isPending}
                              key={open.mode}
                              mode={open.mode}
                              onClose={() => setOpen(null)}
                              onSave={(reason, refund) => undoMutation.mutate({ payment: row, mode: open.mode, reason, refund })}
                              payment={row}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
};

export { PaymentsPanel };
