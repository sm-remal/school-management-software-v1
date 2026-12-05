"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { type LeaveType, type LeaveTypeInput, suggestedLeaveTypes } from "../types/leave.types";
import { createLeaveType, updateLeaveType } from "./leave-api";

type Draft = { name: string; code: string; isPaid: boolean; quota: string };
const emptyDraft: Draft = { name: "", code: "", isPaid: true, quota: "" };

const toInput = (draft: Draft): LeaveTypeInput => ({
  name: draft.name.trim(),
  code: draft.code.trim().toUpperCase(),
  isPaid: draft.isPaid,
  annualQuota: draft.quota.trim() === "" ? null : Number(draft.quota),
});

type LeaveTypesPanelProps = Readonly<{
  types: readonly LeaveType[];
  canManage: boolean;
  accessToken: string;
  requireCsrf: () => string;
}>;

const LeaveTypesPanel = ({ types, canManage, accessToken, requireCsrf }: LeaveTypesPanelProps) => {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onDone = () => {
    setError(null);
    setDraft(emptyDraft);
    setEditingId(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.leave.types() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.leave.root() });
  };
  const onError = (mutationError: unknown) =>
    setError(mutationError instanceof ApiError ? mutationError.message : "The leave type could not be saved.");

  const saveMutation = useMutation({
    mutationFn: (input: LeaveTypeInput) =>
      editingId
        ? updateLeaveType(editingId, input, accessToken, requireCsrf())
        : createLeaveType(input, accessToken, requireCsrf()),
    onSuccess: onDone,
    onError,
  });
  const statusMutation = useMutation({
    mutationFn: (type: LeaveType) =>
      updateLeaveType(
        type.id,
        { status: type.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: onDone,
    onError,
  });

  const quotaInvalid = draft.quota.trim() !== "" && !(Number.isInteger(Number(draft.quota)) && Number(draft.quota) > 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Leave types apply to every branch. A yearly quota limits approved + pending days per employee per calendar
        year; leave it empty for no limit. Unpaid types are reported to payroll.
      </p>
      {error ? <ErrorState description={error} title="Not saved" /> : null}

      {types.length === 0 ? (
        <EmptyState
          description={`No leave types yet. Common ones: ${suggestedLeaveTypes.map((type) => type.name).join(", ")}.`}
          title="No leave types"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Code</th>
                <th className="px-3 py-3">Paid</th>
                <th className="px-3 py-3">Yearly quota</th>
                <th className="px-3 py-3">Status</th>
                {canManage ? <th className="px-3 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {types.map((type) => (
                <tr key={type.id}>
                  <td className="px-3 py-2 font-medium">{type.name}</td>
                  <td className="px-3 py-2">{type.code}</td>
                  <td className="px-3 py-2">{type.isPaid ? "Paid" : "Unpaid"}</td>
                  <td className="px-3 py-2">{type.annualQuota ?? "No limit"}</td>
                  <td className="px-3 py-2">{type.status === "ACTIVE" ? "Active" : "Inactive"}</td>
                  {canManage ? (
                    <td className="space-x-2 px-3 py-2 text-right">
                      <Button
                        onClick={() => {
                          setEditingId(type.id);
                          setDraft({
                            name: type.name,
                            code: type.code,
                            isPaid: type.isPaid,
                            quota: type.annualQuota === null ? "" : String(type.annualQuota),
                          });
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Edit
                      </Button>
                      <Button
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate(type)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {type.status === "ACTIVE" ? "Deactivate" : "Activate"}
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canManage ? (
        <form
          className="space-y-3 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            saveMutation.mutate(toInput(draft));
          }}
        >
          <h3 className="text-sm font-semibold">{editingId ? "Edit leave type" : "Add leave type"}</h3>
          <div className="grid gap-3 md:grid-cols-4">
            <label className="block space-y-1 text-sm" htmlFor="leave-type-name">
              <span>Name</span>
              <Input
                id="leave-type-name"
                maxLength={60}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Casual leave"
                value={draft.name}
              />
            </label>
            <label className="block space-y-1 text-sm" htmlFor="leave-type-code">
              <span>Code</span>
              <Input
                id="leave-type-code"
                maxLength={20}
                onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })}
                placeholder="CASUAL"
                value={draft.code}
              />
            </label>
            <label className="block space-y-1 text-sm" htmlFor="leave-type-quota">
              <span>Yearly quota (days)</span>
              <Input
                aria-invalid={quotaInvalid}
                id="leave-type-quota"
                inputMode="numeric"
                onChange={(event) => setDraft({ ...draft, quota: event.target.value })}
                placeholder="No limit"
                value={draft.quota}
              />
            </label>
            <label className="flex items-center gap-2 pt-6 text-sm" htmlFor="leave-type-paid">
              <input
                checked={draft.isPaid}
                id="leave-type-paid"
                onChange={(event) => setDraft({ ...draft, isPaid: event.target.checked })}
                type="checkbox"
              />
              Paid leave
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={saveMutation.isPending || draft.name.trim().length < 2 || draft.code.trim().length < 2 || quotaInvalid}
              type="submit"
            >
              {editingId ? "Save changes" : "Add leave type"}
            </Button>
            {editingId ? (
              <Button
                onClick={() => {
                  setEditingId(null);
                  setDraft(emptyDraft);
                }}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
            ) : (
              types.length === 0 && (
                <span className="flex flex-wrap gap-1">
                  {suggestedLeaveTypes.map((suggestion) => (
                    <Button
                      key={suggestion.code}
                      onClick={() =>
                        setDraft({
                          name: suggestion.name,
                          code: suggestion.code,
                          isPaid: suggestion.isPaid,
                          quota: suggestion.annualQuota === null ? "" : String(suggestion.annualQuota),
                        })
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {suggestion.name}
                    </Button>
                  ))}
                </span>
              )
            )}
          </div>
        </form>
      ) : null}
    </div>
  );
};

export { LeaveTypesPanel };
