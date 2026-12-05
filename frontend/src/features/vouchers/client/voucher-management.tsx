"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountingMessage } from "@/features/accounting/client/accounting-shared";
import { taka } from "@/features/accounting/types/accounting.types";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  statusLabels,
  typeLabels,
  type Voucher,
  type VoucherFilters,
  type VoucherStatus,
  type VoucherType,
  voucherTypes,
} from "../types/voucher.types";
import { listVouchers } from "./voucher-api";
import { VoucherDetail } from "./voucher-detail";
import { VoucherForm } from "./voucher-form";

// Vouchers (general accounting step 9b), one branch at a time. See
// docs/ACCOUNTING.md#vouchers.

type View = Readonly<{ mode: "list" } | { mode: "new" } | { mode: "edit"; voucher: Voucher } | { mode: "view"; id: string }>;

const emptyFilters: VoucherFilters = { from: "", to: "", type: "", status: "", search: "", page: 1 };
const statuses: readonly VoucherStatus[] = ["DRAFT", "POSTED", "CANCELLED", "REVERSED"];

const VoucherList = ({
  accessToken,
  branchId,
  onOpen,
}: Readonly<{ accessToken: string; branchId: string; onOpen: (id: string) => void }>) => {
  const [filters, setFilters] = useState<VoucherFilters>(emptyFilters);
  const listQuery = useQuery({
    queryKey: queryKeys.vouchers.list(branchId, JSON.stringify(filters)),
    queryFn: () => listVouchers(branchId, filters, accessToken),
  });
  const set = (patch: Partial<VoucherFilters>) => setFilters({ ...filters, page: 1, ...patch });
  const page = listQuery.data?.data;
  const pages = page ? Math.max(1, Math.ceil(page.total / page.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-5">
        <Field id="voucher-from" label="From">
          <Input id="voucher-from" onChange={(event) => set({ from: event.target.value })} type="date" value={filters.from} />
        </Field>
        <Field id="voucher-to" label="To">
          <Input id="voucher-to" onChange={(event) => set({ to: event.target.value })} type="date" value={filters.to} />
        </Field>
        <Field id="voucher-filter-type" label="Type">
          <select
            className={selectClassName}
            id="voucher-filter-type"
            onChange={(event) => set({ type: event.target.value as VoucherType | "" })}
            value={filters.type}
          >
            <option value="">All types</option>
            {voucherTypes.map((type) => (
              <option key={type} value={type}>
                {typeLabels[type]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="voucher-filter-status" label="Status">
          <select
            className={selectClassName}
            id="voucher-filter-status"
            onChange={(event) => set({ status: event.target.value as VoucherStatus | "" })}
            value={filters.status}
          >
            <option value="">All</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="voucher-search" label="Search">
          <Input
            id="voucher-search"
            onChange={(event) => set({ search: event.target.value })}
            placeholder="Number, name, narration, cheque"
            value={filters.search}
          />
        </Field>
      </div>

      {listQuery.isPending ? <LoadingState label="Loading vouchers" /> : null}
      {listQuery.isError ? (
        <ErrorState description={accountingMessage(listQuery.error, "Please try again.")} title="Vouchers could not be loaded" />
      ) : null}
      {page && page.items.length === 0 ? (
        <EmptyState description="Make a voucher with the New voucher button, or change the filters." title="No vouchers" />
      ) : null}
      {page && page.items.length > 0 ? (
        <>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">No.</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Party / narration</th>
                  <th className="px-4 py-3 text-right">Amount (৳)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Made by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {page.items.map((item) => (
                  <tr
                    className={`cursor-pointer hover:bg-muted/40 ${item.status === "CANCELLED" || item.status === "REVERSED" ? "text-muted-foreground" : ""}`}
                    key={item.id}
                    onClick={() => onOpen(item.id)}
                  >
                    <td className="px-4 py-3">{item.date}</td>
                    <td className="px-4 py-3 font-mono text-xs">
                      <button className="underline" onClick={() => onOpen(item.id)} type="button">
                        {item.voucherNo}
                      </button>
                    </td>
                    <td className="px-4 py-3">{typeLabels[item.type]}</td>
                    <td className="px-4 py-3">
                      {item.partyName ?? ""}
                      {item.partyName && item.narration ? " · " : ""}
                      <span className="text-muted-foreground">{item.narration ?? ""}</span>
                    </td>
                    <td className="px-4 py-3 text-right">{taka(item.total)}</td>
                    <td className="px-4 py-3">
                      {statusLabels[item.status]}
                      {item.reversalOf ? <span className="text-muted-foreground"> (reversal)</span> : null}
                    </td>
                    <td className="px-4 py-3">{item.createdByName ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span>
              {page.total} voucher{page.total === 1 ? "" : "s"} · page {page.page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button
                disabled={filters.page <= 1}
                onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={filters.page >= pages}
                onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};

const VoucherManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>({ mode: "list" });
  const branchId = selected ?? assignedBranches[0]?.id ?? null;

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
  const branchName = assignedBranches.find((branch) => branch.id === branchId)?.name ?? "";
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all(branchId) });
    // Accounts in use and fiscal-year counts change with vouchers.
    await queryClient.invalidateQueries({ queryKey: queryKeys.accounting.all(branchId) });
  };
  const saved = async (voucher: Voucher) => {
    await refresh();
    setView({ mode: "view", id: voucher.id });
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Receipts, payments, contra, journal and expense vouchers. A draft can change; a posted voucher can only be reversed."
        title="Vouchers"
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-xs">
          <Field id="vouchers-branch" label="Branch">
            <select
              className={selectClassName}
              disabled={view.mode === "new" || view.mode === "edit"}
              id="vouchers-branch"
              onChange={(event) => {
                setSelected(event.target.value);
                setView({ mode: "list" });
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
        </div>
        {can("accounting.create") && view.mode === "list" ? (
          <Button onClick={() => setView({ mode: "new" })} type="button">
            New voucher
          </Button>
        ) : null}
      </div>

      {view.mode === "list" ? (
        <VoucherList accessToken={accessToken} branchId={branchId} key={branchId} onOpen={(id) => setView({ mode: "view", id })} />
      ) : null}
      {view.mode === "new" || view.mode === "edit" ? (
        <VoucherForm
          accessToken={accessToken}
          branchId={branchId}
          canPost={can("accounting.approve")}
          editing={view.mode === "edit" ? view.voucher : null}
          key={view.mode === "edit" ? view.voucher.id : "new"}
          onCancel={() => setView(view.mode === "edit" ? { mode: "view", id: view.voucher.id } : { mode: "list" })}
          onDone={saved}
          requireCsrf={requireCsrf}
        />
      ) : null}
      {view.mode === "view" ? (
        <VoucherDetail
          accessToken={accessToken}
          branchId={branchId}
          branchName={branchName}
          can={can}
          key={view.id}
          onBack={() => setView({ mode: "list" })}
          onChanged={refresh}
          onEdit={(voucher) => setView({ mode: "edit", voucher })}
          onOpen={(id) => setView({ mode: "view", id })}
          requireCsrf={requireCsrf}
          voucherId={view.id}
        />
      ) : null}
    </section>
  );
};

export { VoucherManagement };
