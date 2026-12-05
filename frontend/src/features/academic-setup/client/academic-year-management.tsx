"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmActionButton, EmptyState, ErrorState, FormMessage, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { createAcademicYear, listAcademicYears, postAcademicYearAction, updateAcademicYear } from "./academic-year-api";
import type { AcademicYear } from "../types/academic-year.types";

const academicYearFormSchema = z
  .object({
    name: z.string().trim().min(1, "Academic year name is required").max(80),
    startDate: z.iso.date("Enter a valid start date"),
    endDate: z.iso.date("Enter a valid end date"),
    isCurrent: z.boolean(),
  })
  .refine((value) => value.startDate <= value.endDate, {
    message: "Start date must be on or before end date",
    path: ["endDate"],
  });

type AcademicYearFormValues = z.input<typeof academicYearFormSchema>;

const emptyFormValues: AcademicYearFormValues = {
  name: "",
  startDate: "",
  endDate: "",
  isCurrent: false,
};

const displayDate = (value: string): string => value.slice(0, 10);

const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : "The academic-year change could not be completed. Please try again.";

const AcademicYearManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingYear, setEditingYear] = useState<AcademicYear | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const canDeactivate = permissionCodes.includes("academic-setup.deactivate");
  const form = useForm<AcademicYearFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(academicYearFormSchema),
  });
  const yearsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });

  const refresh = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.academicYears.list(branchId) });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (values: AcademicYearFormValues) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      }
      const data = academicYearFormSchema.parse(values);
      if (editingYear) {
        return updateAcademicYear(
          branchId,
          editingYear.id,
          { name: data.name, startDate: data.startDate, endDate: data.endDate },
          accessToken,
          csrfToken,
        );
      }
      return createAcademicYear(branchId, data, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
      setEditingYear(null);
      setIsFormOpen(false);
      form.reset(emptyFormValues);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ year, action }: { year: AcademicYear; action: "activate" | "current" | "deactivate" }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      }
      return postAcademicYearAction(branchId, year.id, action, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const openCreate = (): void => {
    setActionError(null);
    setEditingYear(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEdit = (year: AcademicYear): void => {
    setActionError(null);
    setEditingYear(year);
    form.reset({
      name: year.name,
      startDate: displayDate(year.startDate),
      endDate: displayDate(year.endDate),
      isCurrent: year.isCurrent,
    });
    setIsFormOpen(true);
  };

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  if (yearsQuery.isPending) {
    return <LoadingState label="Loading academic years" />;
  }
  if (yearsQuery.isError) {
    return <ErrorState description={errorMessage(yearsQuery.error)} title="Academic years could not be loaded" />;
  }

  const years = yearsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={canCreate ? <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate} type="button">Add academic year</Button> : undefined}
        description="Configure the academic years used by this branch. Only one active academic year can be current at a time."
        title="Academic years"
      />
      <label className="block max-w-sm space-y-2 text-sm font-medium" htmlFor="academic-year-branch">
        Branch
        <select
          className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="academic-year-branch"
          onChange={(event) => setSelectedBranchId(event.target.value)}
          value={branchId ?? ""}
        >
          {assignedBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
      </label>
      {actionError ? <ErrorState description={actionError} title="Academic-year change failed" /> : null}
      {isFormOpen ? (
        <form className="space-y-4 border border-border bg-card p-5" noValidate onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}>
          <h2 className="font-heading text-lg font-semibold">{editingYear ? `Edit ${editingYear.name}` : "Add academic year"}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-2 text-sm font-medium" htmlFor="academic-year-name">Name<input className="block h-10 w-full border border-input bg-background px-3" id="academic-year-name" {...form.register("name")} /><FormMessage id="academic-year-name-error" message={form.formState.errors.name?.message} /></label>
            <label className="space-y-2 text-sm font-medium" htmlFor="academic-year-start">Start date<input className="block h-10 w-full border border-input bg-background px-3" id="academic-year-start" type="date" {...form.register("startDate")} /><FormMessage id="academic-year-start-error" message={form.formState.errors.startDate?.message} /></label>
            <label className="space-y-2 text-sm font-medium" htmlFor="academic-year-end">End date<input className="block h-10 w-full border border-input bg-background px-3" id="academic-year-end" type="date" {...form.register("endDate")} /><FormMessage id="academic-year-end-error" message={form.formState.errors.endDate?.message} /></label>
          </div>
          {!editingYear ? <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" {...form.register("isCurrent")} /> Set as current academic year</label> : null}
          <div className="flex gap-2"><Button disabled={saveMutation.isPending} type="submit">{saveMutation.isPending ? "Saving…" : editingYear ? "Save changes" : "Create academic year"}</Button><Button disabled={saveMutation.isPending} onClick={() => { setEditingYear(null); setIsFormOpen(false); form.reset(emptyFormValues); }} type="button" variant="outline">Cancel</Button></div>
        </form>
      ) : null}
      {years.length === 0 ? <EmptyState description="Create the first academic year for this branch." title="No academic years found" /> : (
        <div className="overflow-x-auto border border-border bg-card"><table className="min-w-full text-left text-sm"><thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Academic year</th><th className="px-4 py-3">Dates</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-border">{years.map((year) => <tr key={year.id}><td className="px-4 py-4 font-medium">{year.name}{year.isCurrent ? <span className="ml-2 bg-green-100 px-2 py-1 text-xs text-green-800">CURRENT</span> : null}</td><td className="px-4 py-4 text-muted-foreground">{displayDate(year.startDate)} to {displayDate(year.endDate)}</td><td className="px-4 py-4"><span className={year.status === "ACTIVE" ? "bg-green-100 px-2 py-1 text-xs text-green-800" : "bg-muted px-2 py-1 text-xs text-muted-foreground"}>{year.status}</span></td><td className="px-4 py-4"><div className="flex justify-end gap-2">{canUpdate ? <Button onClick={() => openEdit(year)} size="sm" type="button" variant="outline">Edit</Button> : null}{canUpdate && year.status === "ACTIVE" && !year.isCurrent ? <Button disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ year, action: "current" })} size="sm" type="button" variant="outline">Set current</Button> : null}{canDeactivate && year.status === "ACTIVE" ? <ConfirmActionButton disabled={actionMutation.isPending} onConfirm={() => actionMutation.mutate({ year, action: "deactivate" })} size="sm" type="button" variant="destructive">Deactivate</ConfirmActionButton> : null}{canUpdate && year.status === "INACTIVE" ? <Button disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ year, action: "activate" })} size="sm" type="button" variant="outline">Activate</Button> : null}</div></td></tr>)}</tbody></table></div>
      )}
    </section>
  );
};

export { AcademicYearManagement, academicYearFormSchema };
export type { AcademicYearFormValues };
