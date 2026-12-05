"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  amountLabel,
  type Discount,
  type DiscountStatus,
  kindLabels,
  periodLabel,
  stateLabel,
  statusLabels,
} from "../types/fee-discount.types";
import { changeDiscount, type DiscountAction, listDiscounts } from "./fee-discount-api";
import { FeeDiscountForm } from "./fee-discount-form";
import { FeePreview } from "./fee-preview";

type Filter = DiscountStatus | "ALL";
const filters: readonly Filter[] = ["PENDING", "APPROVED", "REJECTED", "CANCELLED", "ALL"];

// The action form open under a row.
type Acting = Readonly<{ discount: Discount; action: DiscountAction["action"] }>;

const actionTitles: Readonly<Record<DiscountAction["action"], string>> = {
  approve: "Approve",
  reject: "Reject",
  cancel: "Cancel the request",
  end: "Stop discount",
};

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

// Fee discounts and scholarships (Phase 8 step 2).
const FeeDiscountManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [creating, setCreating] = useState(false);
  const [acting, setActing] = useState<Acting | null>(null);
  const [note, setNote] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showFees, setShowFees] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const can = (code: string) => permissionCodes.includes(code);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const listQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.feeDiscounts.list(branchId ?? "", filter),
    queryFn: () => listDiscounts(branchId ?? "", filter === "ALL" ? null : filter, accessToken ?? ""),
  });

  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.feeDiscounts.all(branchId ?? "") });

  const actionMutation = useMutation({
    mutationFn: (input: { discountId: string; change: DiscountAction }) =>
      changeDiscount(branchId ?? "", input.discountId, input.change, accessToken ?? "", requireCsrf()),
    onSuccess: async (response) => {
      setActing(null);
      setError(null);
      setNotice(`${response.data.student.name}: ${stateLabel(response.data).toLowerCase()}.`);
      await refresh();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The discount could not be changed.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const open = (discount: Discount, action: DiscountAction["action"]) => {
    setNotice(null);
    setError(null);
    setNote("");
    setEndDate(discount.validTo && discount.validTo < dhakaToday() ? discount.validTo : dhakaToday());
    setActing({ discount, action });
  };

  const submitAction = () => {
    if (!acting) return;
    const text = note.trim();
    const change: DiscountAction | null =
      acting.action === "approve"
        ? { action: "approve", note: text.length >= 3 ? text : null }
        : acting.action === "end"
          ? text.length >= 3 && endDate
            ? { action: "end", endDate, reason: text }
            : null
          : text.length >= 3
            ? { action: acting.action, note: text }
            : null;
    if (change) actionMutation.mutate({ discountId: acting.discount.id, change });
  };

  const actionsFor = (discount: Discount) => {
    const buttons: { action: DiscountAction["action"]; label: string }[] = [];
    if (discount.status === "PENDING" && can("fees.approve")) {
      buttons.push({ action: "approve", label: "Approve" }, { action: "reject", label: "Reject" });
    }
    if (discount.status === "PENDING" && can("fees.create")) buttons.push({ action: "cancel", label: "Cancel" });
    if (discount.status === "APPROVED" && !discount.endedAt && discount.timing !== "OVER" && can("fees.approve")) {
      buttons.push({ action: "end", label: "Stop discount" });
    }
    return buttons;
  };

  const renderActionForm = (current: Acting) => {
    const needsNote = current.action !== "approve";
    return (
      <form
        className="space-y-3 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submitAction();
        }}
      >
        <p className="font-medium">
          {actionTitles[current.action]}: {current.discount.student.name}, {current.discount.head?.name ?? "all fees"}{" "}
          {amountLabel(current.discount)}
        </p>
        <p className="text-muted-foreground">Reason given: {current.discount.reason}</p>
        {current.action === "end" ? (
          <p className="text-muted-foreground">
            The discount applies up to the last day below; bills after it are not reduced. Earlier months keep their
            discount, and nothing is deleted.
          </p>
        ) : null}
        <div className="grid gap-3 md:grid-cols-3">
          {current.action === "end" ? (
            <Field id="discount-end" label="Last day of the discount">
              <Input id="discount-end" onChange={(event) => setEndDate(event.target.value)} type="date" value={endDate} />
            </Field>
          ) : null}
          <div className="md:col-span-2">
            <Field
              id="discount-note"
              label={needsNote ? "Reason (kept on record)" : "Note (optional, kept on record)"}
            >
              <Input id="discount-note" maxLength={500} onChange={(event) => setNote(event.target.value)} value={note} />
            </Field>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            disabled={actionMutation.isPending || (needsNote && note.trim().length < 3)}
            type="submit"
            variant={current.action === "approve" ? "default" : "destructive"}
          >
            {actionTitles[current.action]}
          </Button>
          <Button onClick={() => setActing(null)} type="button" variant="outline">
            Close
          </Button>
        </div>
      </form>
    );
  };

  const renderList = () => {
    if (listQuery.isPending) return <LoadingState label="Loading discounts" />;
    if (listQuery.isError) {
      return <ErrorState description={feeMessage(listQuery.error, "Please try again.")} title="Discounts could not be loaded" />;
    }
    const rows = listQuery.data.data;
    if (rows.length === 0) {
      return (
        <EmptyState
          description={filter === "PENDING" ? "Nothing is waiting for approval." : "No discounts in this list."}
          title="No discounts"
        />
      );
    }
    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Student</th>
              <th className="px-3 py-2">Fee head</th>
              <th className="px-3 py-2">Discount</th>
              <th className="px-3 py-2">Period</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Reason and record</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((discount) => (
              <Fragment key={discount.id}>
                <tr>
                  <td className="px-3 py-2">
                    <button
                      className="font-medium underline-offset-2 hover:underline"
                      onClick={() => setShowFees(showFees === discount.id ? null : discount.id)}
                      type="button"
                    >
                      {discount.student.name}
                    </button>
                    <span className="block text-xs text-muted-foreground">{discount.student.studentNumber}</span>
                  </td>
                  <td className="px-3 py-2">{discount.head?.name ?? "All fee heads"}</td>
                  <td className="px-3 py-2">
                    {amountLabel(discount)}
                    <span className="block text-xs text-muted-foreground">{kindLabels[discount.kind]}</span>
                  </td>
                  <td className="px-3 py-2">{periodLabel(discount)}</td>
                  <td className="px-3 py-2">{stateLabel(discount)}</td>
                  <td className="max-w-80 px-3 py-2 text-xs">
                    <p>{discount.reason}</p>
                    <p className="text-muted-foreground">
                      Asked by {discount.requestedByName ?? "—"} on {discount.createdAt.slice(0, 10)}
                    </p>
                    {discount.decidedAt ? (
                      <p className="text-muted-foreground">
                        {statusLabels[discount.status]} by {discount.decidedByName ?? "—"} on{" "}
                        {discount.decidedAt.slice(0, 10)}
                        {discount.decisionNote ? `: ${discount.decisionNote}` : ""}
                      </p>
                    ) : null}
                    {discount.endedAt ? (
                      <p className="text-muted-foreground">
                        Ended by {discount.endedByName ?? "—"} on {discount.endedAt.slice(0, 10)}: {discount.endReason}
                      </p>
                    ) : null}
                  </td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">
                    {actionsFor(discount).map((button) => (
                      <Button
                        key={button.action}
                        onClick={() => open(discount, button.action)}
                        size="sm"
                        type="button"
                        variant={button.action === "approve" ? "default" : "outline"}
                      >
                        {button.label}
                      </Button>
                    ))}
                  </td>
                </tr>
                {acting?.discount.id === discount.id ? (
                  <tr>
                    <td className="bg-muted/30 text-sm" colSpan={7}>
                      {renderActionForm(acting)}
                    </td>
                  </tr>
                ) : null}
                {showFees === discount.id ? (
                  <tr>
                    <td className="p-2" colSpan={7}>
                      <FeePreview accessToken={accessToken} branchId={branchId} studentId={discount.student.id} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Discounts and scholarships of students. Someone asks for one with a reason; the branch admin approves it. Only approved discounts reduce the bills."
        title="Fee discounts"
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-xs">
          <Field id="discount-branch" label="Branch">
            <select
              className={selectClassName}
              id="discount-branch"
              onChange={(event) => {
                setSelectedBranchId(event.target.value);
                setActing(null);
                setCreating(false);
                setShowFees(null);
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
        {can("fees.create") && !creating ? (
          <Button
            onClick={() => {
              setNotice(null);
              setCreating(true);
            }}
            type="button"
          >
            New discount
          </Button>
        ) : null}
      </div>

      {creating ? (
        <FeeDiscountForm
          accessToken={accessToken}
          branchId={branchId}
          key={branchId}
          onCancel={() => setCreating(false)}
          onDone={async (message) => {
            setCreating(false);
            setNotice(message);
            setFilter("PENDING");
            await refresh();
          }}
          requireCsrf={requireCsrf}
        />
      ) : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}

      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {filters.map((item) => (
          <Button
            aria-selected={filter === item}
            key={item}
            onClick={() => {
              setFilter(item);
              setActing(null);
            }}
            role="tab"
            type="button"
            variant={filter === item ? "default" : "outline"}
          >
            {item === "ALL" ? "All" : statusLabels[item]}
          </Button>
        ))}
      </div>
      {renderList()}
    </section>
  );
};

export { FeeDiscountManagement };
