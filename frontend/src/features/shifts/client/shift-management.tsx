"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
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
import { createShift, listShifts, setShiftStatus, updateShift } from "./shift-api";
import type { Shift, ShiftDay } from "../types/shift.types";

const days = [
  "SATURDAY",
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
] as const satisfies readonly ShiftDay[];

const dayLabel = (day: ShiftDay): string =>
  `${day.slice(0, 1)}${day.slice(1).toLowerCase()}`;

const time = z
  .string()
  .refine(
    (value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
    "Use the 24-hour HH:mm format",
  );

const shiftFormSchema = z.object({
  name: z.string().trim().min(1, "Shift name is required").max(120),
  code: z
    .string()
    .trim()
    .min(1, "Shift code is required")
    .max(40)
    .regex(/^[A-Z0-9][A-Z0-9_-]*$/, "Use uppercase letters, numbers, hyphens, or underscores"),
  workingDays: z.array(z.enum(days)),
  offDays: z.array(z.enum(days)),
  startTime: time,
  endTime: time,
  lateAfter: time,
  earlyLeaveBefore: time,
});

type ShiftFormValues = z.input<typeof shiftFormSchema>;

const emptyFormValues: ShiftFormValues = {
  name: "",
  code: "",
  workingDays: [],
  offDays: [],
  startTime: "",
  endTime: "",
  lateAfter: "",
  earlyLeaveBefore: "",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The shift change could not be completed. Please try again.";

type DayPickerProps = Readonly<{
  id: string;
  label: string;
  value: readonly ShiftDay[];
  onChange: (days: ShiftDay[]) => void;
}>;

const DayPicker = ({ id, label, value, onChange }: DayPickerProps) => (
  <fieldset className="space-y-2">
    <legend className="text-sm font-medium">{label}</legend>
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {days.map((day) => {
        const checkboxId = `${id}-${day.toLowerCase()}`;
        const checked = value.includes(day);
        return (
          <label className="flex cursor-pointer items-center gap-2 text-sm" htmlFor={checkboxId} key={day}>
            <input
              checked={checked}
              id={checkboxId}
              onChange={() =>
                onChange(
                  checked ? value.filter((item) => item !== day) : [...value, day],
                )
              }
              type="checkbox"
            />
            {dayLabel(day)}
          </label>
        );
      })}
    </div>
  </fieldset>
);

const ShiftManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const canDeactivate = permissionCodes.includes("academic-setup.deactivate");
  const form = useForm<ShiftFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(shiftFormSchema),
  });
  // useWatch (not form.watch) keeps these values compatible with the React compiler.
  const workingDays = useWatch({ control: form.control, name: "workingDays" });
  const offDays = useWatch({ control: form.control, name: "offDays" });

  const shiftsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.shifts.list(branchId ?? ""),
    queryFn: () => listShifts(branchId ?? "", accessToken ?? ""),
  });

  const refresh = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.shifts.list(branchId) });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (values: ShiftFormValues) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const data = shiftFormSchema.parse(values);
      const input = {
        ...data,
        startTime: data.startTime || null,
        endTime: data.endTime || null,
        lateAfter: data.lateAfter || null,
        earlyLeaveBefore: data.earlyLeaveBefore || null,
      };

      return editingShift
        ? updateShift(branchId, editingShift.id, input, accessToken, csrfToken)
        : createShift(branchId, input, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
      setEditingShift(null);
      setIsFormOpen(false);
      form.reset(emptyFormValues);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({ shift, action }: { shift: Shift; action: "activate" | "deactivate" }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }
      return setShiftStatus(branchId, shift.id, action, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const openCreate = (): void => {
    setActionError(null);
    setEditingShift(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEdit = (shift: Shift): void => {
    setActionError(null);
    setEditingShift(shift);
    form.reset({
      name: shift.name,
      code: shift.code,
      workingDays: [...shift.workingDays],
      offDays: [...shift.offDays],
      startTime: shift.startTime ?? "",
      endTime: shift.endTime ?? "",
      lateAfter: shift.lateAfter ?? "",
      earlyLeaveBefore: shift.earlyLeaveBefore ?? "",
    });
    setIsFormOpen(true);
  };

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  if (shiftsQuery.isPending) return <LoadingState label="Loading shifts" />;
  if (shiftsQuery.isError) {
    return <ErrorState description={getErrorMessage(shiftsQuery.error)} title="Shifts could not be loaded" />;
  }

  const shifts = shiftsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={canCreate ? <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate} type="button">Add shift</Button> : undefined}
        description="Manage branch shift schedules and attendance-related time metadata."
        title="Shifts"
      />
      <label className="block max-w-sm space-y-2 text-sm font-medium" htmlFor="shift-branch">
        Branch
        <select
          className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="shift-branch"
          onChange={(event) => setSelectedBranchId(event.target.value)}
          value={branchId ?? ""}
        >
          {assignedBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
      </label>
      {actionError ? <ErrorState description={actionError} title="Shift change failed" /> : null}
      {isFormOpen ? (
        <form className="space-y-5 border border-border bg-card p-5" noValidate onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}>
          <h2 className="font-heading text-lg font-semibold">{editingShift ? `Edit ${editingShift.name}` : "Add shift"}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-medium" htmlFor="shift-name">Name<Input id="shift-name" {...form.register("name")} /><FormMessage id="shift-name-error" message={form.formState.errors.name?.message} /></label>
            <label className="space-y-2 text-sm font-medium" htmlFor="shift-code">Code<Input id="shift-code" {...form.register("code")} /><FormMessage id="shift-code-error" message={form.formState.errors.code?.message} /></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <DayPicker id="working-days" label="Working days" onChange={(value) => form.setValue("workingDays", value, { shouldDirty: true })} value={workingDays} />
            <DayPicker id="off-days" label="Off days" onChange={(value) => form.setValue("offDays", value, { shouldDirty: true })} value={offDays} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-2 text-sm font-medium" htmlFor="shift-start">Start time<Input id="shift-start" type="time" {...form.register("startTime")} /><FormMessage id="shift-start-error" message={form.formState.errors.startTime?.message} /></label>
            <label className="space-y-2 text-sm font-medium" htmlFor="shift-end">End time<Input id="shift-end" type="time" {...form.register("endTime")} /><FormMessage id="shift-end-error" message={form.formState.errors.endTime?.message} /></label>
            <label className="space-y-2 text-sm font-medium" htmlFor="shift-late">Late after<Input id="shift-late" type="time" {...form.register("lateAfter")} /><FormMessage id="shift-late-error" message={form.formState.errors.lateAfter?.message} /></label>
            <label className="space-y-2 text-sm font-medium" htmlFor="shift-early">Early leave before<Input id="shift-early" type="time" {...form.register("earlyLeaveBefore")} /><FormMessage id="shift-early-error" message={form.formState.errors.earlyLeaveBefore?.message} /></label>
          </div>
          <div className="flex gap-2"><Button disabled={saveMutation.isPending} type="submit">{saveMutation.isPending ? "Saving…" : editingShift ? "Save changes" : "Create shift"}</Button><Button disabled={saveMutation.isPending} onClick={() => { setEditingShift(null); setIsFormOpen(false); form.reset(emptyFormValues); }} type="button" variant="outline">Cancel</Button></div>
        </form>
      ) : null}
      {shifts.length === 0 ? <EmptyState description="Create the first shift for this branch." title="No shifts found" /> : (
        <div className="overflow-x-auto border border-border bg-card"><table className="min-w-full text-left text-sm"><thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Shift</th><th className="px-4 py-3">Schedule</th><th className="px-4 py-3">Working days</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-border">{shifts.map((shift) => <tr key={shift.id}><td className="px-4 py-4"><p className="font-medium">{shift.name}</p><p className="text-xs text-muted-foreground">{shift.code}</p></td><td className="px-4 py-4">{shift.startTime ?? "—"} – {shift.endTime ?? "—"}</td><td className="px-4 py-4 text-muted-foreground">{shift.workingDays.map(dayLabel).join(", ") || "Not set"}</td><td className="px-4 py-4"><span className={shift.status === "ACTIVE" ? "bg-green-100 px-2 py-1 text-xs text-green-800" : "bg-muted px-2 py-1 text-xs text-muted-foreground"}>{shift.status}</span></td><td className="px-4 py-4"><div className="flex justify-end gap-2">{canUpdate ? <Button onClick={() => openEdit(shift)} size="sm" type="button" variant="outline">Edit</Button> : null}{shift.status === "ACTIVE" && canDeactivate ? <ConfirmActionButton disabled={statusMutation.isPending} onConfirm={() => statusMutation.mutate({ shift, action: "deactivate" })} size="sm" type="button" variant="destructive">Deactivate</ConfirmActionButton> : null}{shift.status === "INACTIVE" && canUpdate ? <Button disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ shift, action: "activate" })} size="sm" type="button" variant="outline">Activate</Button> : null}</div></td></tr>)}</tbody></table></div>
      )}
    </section>
  );
};

export { ShiftManagement, shiftFormSchema };
export type { ShiftFormValues };
