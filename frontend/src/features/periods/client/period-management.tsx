"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ConfirmActionButton,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  PageHeader,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import type { Period } from "../types/period.types";
import { createPeriod, deletePeriod, listPeriods, updatePeriod } from "./period-api";

const time = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/, "Enter a valid time");

const periodFormSchema = z
  .object({
    name: z.string().trim().min(1, "Period name is required").max(60),
    periodNo: z
      .string()
      .trim()
      .refine(
        (value) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 50,
        "Period number must be a whole number from 1 to 50",
      ),
    startTime: time,
    endTime: time,
    isBreak: z.boolean(),
  })
  .refine((value) => value.startTime < value.endTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  });

type PeriodFormValues = z.input<typeof periodFormSchema>;

const emptyFormValues: PeriodFormValues = {
  name: "",
  periodNo: "",
  startTime: "",
  endTime: "",
  isBreak: false,
};

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The period change could not be completed. Please try again.";

const PeriodManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingPeriod, setEditingPeriod] = useState<Period | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const canDelete = permissionCodes.includes("academic-setup.deactivate");

  const periodsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.periods.list(branchId ?? ""),
    queryFn: () => listPeriods(branchId ?? "", accessToken ?? ""),
  });

  const form = useForm<PeriodFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(periodFormSchema),
  });

  const closeForm = (): void => {
    setEditingPeriod(null);
    setIsFormOpen(false);
    form.reset(emptyFormValues);
  };

  const refresh = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.periods.list(branchId) });
    }
  };

  const requireSession = () => {
    if (!branchId || !accessToken || !csrfToken) {
      throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    }
    return { branchId, accessToken, csrfToken };
  };

  const saveMutation = useMutation({
    mutationFn: async (values: PeriodFormValues) => {
      const session = requireSession();
      const data = periodFormSchema.parse(values);
      const input = { ...data, periodNo: Number(data.periodNo) };
      return editingPeriod
        ? updatePeriod(
            session.branchId,
            editingPeriod.id,
            input,
            session.accessToken,
            session.csrfToken,
          )
        : createPeriod(session.branchId, input, session.accessToken, session.csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
      closeForm();
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (period: Period) => {
      const session = requireSession();
      return deletePeriod(session.branchId, period.id, session.accessToken, session.csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const openCreate = (periods: readonly Period[]): void => {
    setActionError(null);
    setEditingPeriod(null);
    const nextNo = periods.reduce((highest, period) => Math.max(highest, period.periodNo), 0) + 1;
    form.reset({ ...emptyFormValues, periodNo: String(nextNo) });
    setIsFormOpen(true);
  };

  const openEdit = (period: Period): void => {
    setActionError(null);
    setEditingPeriod(period);
    form.reset({
      name: period.name,
      periodNo: String(period.periodNo),
      startTime: period.startTime,
      endTime: period.endTime,
      isBreak: period.isBreak,
    });
    setIsFormOpen(true);
  };

  if (!accessToken) {
    return (
      <ErrorState
        description="Refresh the page and sign in again if needed."
        title="Session is not ready"
      />
    );
  }

  if (assignedBranches.length === 0) {
    return (
      <EmptyState description="No active branch is assigned to this account." title="No branch access" />
    );
  }

  if (periodsQuery.isPending) {
    return <LoadingState label="Loading periods" />;
  }

  if (periodsQuery.isError) {
    return (
      <ErrorState description={getErrorMessage(periodsQuery.error)} title="Periods could not be loaded" />
    );
  }

  const periods = periodsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button
              className="bg-green-600 text-white hover:bg-green-700"
              onClick={() => openCreate(periods)}
              type="button"
            >
              Add period
            </Button>
          ) : undefined
        }
        description="Set up the daily periods and breaks used by the class routine."
        title="Periods"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <label className="space-y-2 text-sm font-medium" htmlFor="period-branch">
          Branch
          <select
            className={selectClassName}
            id="period-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              closeForm();
            }}
            value={branchId ?? ""}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {actionError ? <ErrorState description={actionError} title="Period change failed" /> : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingPeriod ? `Edit ${editingPeriod.name}` : "Add period"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-2 text-sm font-medium" htmlFor="period-no">
              Period no.
              <Input id="period-no" min="1" type="number" {...form.register("periodNo")} />
              <FormMessage id="period-no-error" message={form.formState.errors.periodNo?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="period-name">
              Name
              <Input id="period-name" placeholder="1st period" {...form.register("name")} />
              <FormMessage id="period-name-error" message={form.formState.errors.name?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="period-start">
              Start time
              <Input id="period-start" type="time" {...form.register("startTime")} />
              <FormMessage
                id="period-start-error"
                message={form.formState.errors.startTime?.message}
              />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="period-end">
              End time
              <Input id="period-end" type="time" {...form.register("endTime")} />
              <FormMessage id="period-end-error" message={form.formState.errors.endTime?.message} />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium" htmlFor="period-break">
            <input id="period-break" type="checkbox" {...form.register("isBreak")} />
            This is a break (no class is scheduled in this period)
          </label>
          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending ? "Saving…" : editingPeriod ? "Save changes" : "Create period"}
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={closeForm}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {periods.length === 0 ? (
        <EmptyState
          description="Create the first period for this branch, for example 1st period from 08:00 to 08:45."
          title="No periods found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">No.</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {periods.map((period) => (
                <tr key={period.id}>
                  <td className="px-4 py-4">{period.periodNo}</td>
                  <td className="px-4 py-4 font-medium">{period.name}</td>
                  <td className="px-4 py-4">
                    {period.startTime} – {period.endTime}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        period.isBreak
                          ? "bg-amber-100 px-2 py-1 text-xs text-amber-800"
                          : "bg-blue-100 px-2 py-1 text-xs text-blue-800"
                      }
                    >
                      {period.isBreak ? "BREAK" : "CLASS"}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => openEdit(period)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <ConfirmActionButton
                          disabled={deleteMutation.isPending}
                          onConfirm={() => deleteMutation.mutate(period)}
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Delete
                        </ConfirmActionButton>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export { PeriodManagement, periodFormSchema };
export type { PeriodFormValues };
