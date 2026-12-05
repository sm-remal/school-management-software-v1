"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { taka } from "@/features/fees/types/fee.types";
import { waiveFine } from "@/features/fee-payments/client/fee-payment-api";
import { printReport } from "@/features/results/client/result-report-panel";
import { queryKeys } from "@/lib/client/query-keys";
import {
  type BillKind,
  type BillSetup,
  type BillState,
  billHtml,
  monthName,
  stateLabels,
  stateStyles,
} from "../types/fee-invoice.types";
import { type BillFilter, cancelBill, getBill, listBills } from "./fee-invoice-api";

type Props = Readonly<{
  accessToken: string;
  branchId: string;
  setup: BillSetup;
  requireCsrf: () => string;
  can: (code: string) => boolean;
}>;

// One bill: its lines, print and cancel.
const BillDetailPanel = ({
  accessToken,
  branchId,
  invoiceId,
  requireCsrf,
  can,
  onClose,
}: Omit<Props, "setup"> & Readonly<{ invoiceId: string; onClose: () => void }>) => {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiving, setWaiving] = useState<string | null>(null);
  const [waiveReason, setWaiveReason] = useState("");
  const waiveMutation = useMutation({
    mutationFn: () => waiveFine(branchId, waiving ?? "", waiveReason.trim(), accessToken, requireCsrf()),
    onSuccess: async () => {
      setWaiving(null);
      setWaiveReason("");
      setError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.feeInvoices.all(branchId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.feePayments.all(branchId) }),
      ]);
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The fine could not be waived.")),
  });
  const detailQuery = useQuery({
    queryKey: queryKeys.feeInvoices.detail(branchId, invoiceId),
    queryFn: () => getBill(branchId, invoiceId, accessToken),
  });
  const cancelMutation = useMutation({
    mutationFn: () => cancelBill(branchId, invoiceId, reason.trim(), accessToken, requireCsrf()),
    onSuccess: async () => {
      setAsking(false);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.feeInvoices.all(branchId) });
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The bill could not be cancelled.")),
  });

  if (detailQuery.isPending) return <LoadingState label="Loading the bill" />;
  if (detailQuery.isError) {
    return <ErrorState description={feeMessage(detailQuery.error, "Please try again.")} title="Bill could not be loaded" />;
  }
  const bill = detailQuery.data.data;
  return (
    <div className="space-y-3 border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          {bill.invoiceNo} — {bill.student.name} ({bill.student.studentNumber}) —{" "}
          <span className={`px-2 py-0.5 text-xs ${stateStyles[bill.state]}`}>{stateLabels[bill.state]}</span>
        </p>
        <div className="flex gap-2">
          <Button onClick={() => printReport(billHtml(bill))} size="sm" type="button" variant="outline">
            Print bill
          </Button>
          {can("fees.approve") && bill.state !== "CANCELLED" && bill.paidTotal === 0 ? (
            <Button onClick={() => setAsking(true)} size="sm" type="button" variant="outline">
              Cancel bill
            </Button>
          ) : null}
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Close
          </Button>
        </div>
      </div>
      <p className="text-muted-foreground">
        {bill.title} · {bill.className ?? "—"}
        {bill.sectionName ? ` (${bill.sectionName})` : ""} · roll {bill.rollNumber ?? "—"} · made{" "}
        {bill.issueDate.slice(0, 10)} by {bill.createdByName ?? "—"} · due {bill.dueDate ?? "—"}
      </p>
      <table className="text-left">
        <thead className="text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="py-1 pr-6">Fee</th>
            <th className="py-1 pr-6 text-right">Amount</th>
            <th className="py-1 pr-6 text-right">Discount</th>
            <th className="py-1 text-right">To pay</th>
          </tr>
        </thead>
        <tbody>
          {bill.lines.map((line) => (
            <tr key={`${line.headName}-${line.itemType}`}>
              <td className="py-1 pr-6">{line.headName}</td>
              <td className="py-1 pr-6 text-right">{taka(line.amount)}</td>
              <td className="py-1 pr-6 text-right">{line.discountAmount > 0 ? `− ${taka(line.discountAmount)}` : "—"}</td>
              <td className="py-1 text-right">{taka(line.amount - line.discountAmount)}</td>
            </tr>
          ))}
          <tr className="border-t border-border font-medium">
            <td className="py-1 pr-6">Total</td>
            <td className="py-1 pr-6 text-right">{taka(bill.subtotal)}</td>
            <td className="py-1 pr-6 text-right">{bill.discountTotal > 0 ? `− ${taka(bill.discountTotal)}` : "—"}</td>
            <td className="py-1 text-right">{taka(bill.total)}</td>
          </tr>
          <tr>
            <td className="py-1 pr-6" colSpan={3}>
              Paid / balance
            </td>
            <td className="py-1 text-right">
              {taka(bill.paidTotal)} / {taka(bill.balance)}
            </td>
          </tr>
        </tbody>
      </table>
      {bill.fines.length > 0 ? (
        <div className="space-y-1">
          <p className="font-medium">Fines</p>
          <ul className="space-y-1">
            {bill.fines.map((fine) => (
              <li className={fine.waivedAt ? "text-muted-foreground" : undefined} key={fine.id}>
                {taka(fine.amount)} taka — {fine.reason} (added by {fine.addedByName ?? "—"} on {fine.addedAt.slice(0, 10)})
                {fine.waivedAt
                  ? ` — waived by ${fine.waivedByName ?? "—"} on ${fine.waivedAt.slice(0, 10)}: ${fine.waiveReason ?? ""}`
                  : null}
                {!fine.waivedAt && can("fees.approve") && bill.state !== "CANCELLED" ? (
                  <Button className="ml-2" onClick={() => setWaiving(fine.id)} size="sm" type="button" variant="outline">
                    Waive
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {waiving ? (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (waiveReason.trim().length >= 3) waiveMutation.mutate();
              }}
            >
              <div className="min-w-64 flex-1">
                <Field id="waive-reason" label="Why is the fine waived? (kept on record)">
                  <Input id="waive-reason" maxLength={500} onChange={(event) => setWaiveReason(event.target.value)} value={waiveReason} />
                </Field>
              </div>
              <Button disabled={waiveReason.trim().length < 3 || waiveMutation.isPending} size="sm" type="submit">
                Waive fine
              </Button>
              <Button onClick={() => setWaiving(null)} size="sm" type="button" variant="outline">
                Close
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
      {bill.payments.length > 0 ? (
        <div className="space-y-1">
          <p className="font-medium">Payments</p>
          <ul className="space-y-1">
            {bill.payments.map((payment) => (
              <li className={payment.status === "COMPLETED" ? undefined : "text-muted-foreground line-through"} key={payment.paymentId}>
                {payment.paidOn} — receipt {payment.receiptNo} — {taka(payment.amount)} taka ({payment.method.toLowerCase()})
                {payment.status === "COMPLETED" ? null : (
                  <span className="ml-2 inline-block font-medium text-destructive">
                    {payment.status === "REFUNDED" ? "Refunded" : "Reversed"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {bill.cancelledAt ? (
        <p className="text-destructive">
          Cancelled by {bill.cancelledByName ?? "—"} on {bill.cancelledAt.slice(0, 10)}: {bill.cancelReason}
        </p>
      ) : null}
      {asking ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim().length >= 3) cancelMutation.mutate();
          }}
        >
          <Field id="bill-cancel-reason" label="Why is this bill cancelled? (kept on record)">
            <Input id="bill-cancel-reason" maxLength={500} onChange={(event) => setReason(event.target.value)} value={reason} />
          </Field>
          <div className="flex gap-2">
            <Button disabled={reason.trim().length < 3 || cancelMutation.isPending} type="submit" variant="destructive">
              Cancel bill
            </Button>
            <Button onClick={() => setAsking(false)} type="button" variant="outline">
              Keep it
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
    </div>
  );
};

// The bills of the branch, with filters.
const BillListPanel = ({ accessToken, branchId, setup, requireCsrf, can }: Props) => {
  const [kind, setKind] = useState<BillKind | "">("");
  const [month, setMonth] = useState("");
  const [classId, setClassId] = useState("");
  const [state, setState] = useState<BillState | "">("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const filter: BillFilter = {
    kind: kind || undefined,
    month: month || undefined,
    classId: classId || undefined,
    state: state || undefined,
    search: search.trim() || undefined,
  };
  const listQuery = useQuery({
    queryKey: queryKeys.feeInvoices.list(branchId, JSON.stringify(filter)),
    queryFn: () => listBills(branchId, filter, accessToken),
  });
  const rows = listQuery.data?.data ?? [];
  const sum = (pick: (row: (typeof rows)[number]) => number) =>
    rows.filter((row) => row.state !== "CANCELLED").reduce((total, row) => total + pick(row), 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-5">
        <Field id="bills-kind" label="Kind">
          <select className={selectClassName} id="bills-kind" onChange={(event) => setKind(event.target.value as BillKind | "")} value={kind}>
            <option value="">All</option>
            <option value="MONTHLY">Monthly</option>
            <option value="ONE_TIME">One-time</option>
          </select>
        </Field>
        <Field id="bills-month" label="Month (monthly bills)">
          <Input id="bills-month" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
        </Field>
        <Field id="bills-class" label="Class">
          <select className={selectClassName} id="bills-class" onChange={(event) => setClassId(event.target.value)} value={classId}>
            <option value="">All classes</option>
            {setup.classes.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="bills-state" label="Status">
          <select className={selectClassName} id="bills-state" onChange={(event) => setState(event.target.value as BillState | "")} value={state}>
            <option value="">All</option>
            {(Object.keys(stateLabels) as BillState[]).map((value) => (
              <option key={value} value={value}>
                {stateLabels[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="bills-search" label="Search">
          <Input
            id="bills-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Bill no., name or student ID"
            value={search}
          />
        </Field>
      </div>

      {openId ? (
        <BillDetailPanel
          accessToken={accessToken}
          branchId={branchId}
          can={can}
          invoiceId={openId}
          onClose={() => setOpenId(null)}
          requireCsrf={requireCsrf}
        />
      ) : null}

      {listQuery.isPending ? <LoadingState label="Loading bills" /> : null}
      {listQuery.isError ? (
        <ErrorState description={feeMessage(listQuery.error, "Please try again.")} title="Bills could not be loaded" />
      ) : null}
      {listQuery.data && rows.length === 0 ? (
        <EmptyState description="Make bills on the Monthly bills or One-time bills tab." title="No bills" />
      ) : null}
      {rows.length > 0 ? (
        <>
          <p className="text-sm text-muted-foreground">
            {rows.length} bill(s){rows.length === 1000 ? " (the first 1000; narrow the filters)" : ""} · billed{" "}
            {taka(sum((row) => row.total))} · paid {taka(sum((row) => row.paidTotal))} · due {taka(sum((row) => row.balance))}{" "}
            taka (cancelled bills not counted)
          </p>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Bill no.</th>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Class</th>
                  <th className="px-3 py-2">For</th>
                  <th className="px-3 py-2">Due</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr className={openId === row.id ? "bg-muted/40" : undefined} key={row.id}>
                    <td className="px-3 py-2">
                      <button
                        className="font-mono text-xs underline-offset-2 hover:underline"
                        onClick={() => setOpenId(row.id)}
                        type="button"
                      >
                        {row.invoiceNo}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      {row.student.name}
                      <span className="block text-xs text-muted-foreground">{row.student.studentNumber}</span>
                    </td>
                    <td className="px-3 py-2">
                      {row.className ?? "—"}
                      {row.sectionName ? ` (${row.sectionName})` : ""}
                    </td>
                    <td className="px-3 py-2">{row.month ? monthName(row.month) : row.title}</td>
                    <td className="px-3 py-2">{row.dueDate ?? "—"}</td>
                    <td className="px-3 py-2 text-right">{taka(row.total)}</td>
                    <td className="px-3 py-2 text-right">{taka(row.balance)}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 text-xs ${stateStyles[row.state]}`}>{stateLabels[row.state]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
};

export { BillListPanel };
