"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import type { Holiday } from "../types/holiday.types";
import { createHoliday, listHolidays, setHolidayStatus, updateHoliday } from "./holiday-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown): string => {
  if (!(error instanceof ApiError)) return "The holiday could not be saved. Please try again.";
  const issues = (error.details as { issues?: { message?: string }[] } | undefined)?.issues;
  return issues?.[0]?.message ?? error.message;
};

const formatDate = (value: string): string =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

type Draft = {
  id: string | null;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  isRecurring: boolean;
  appliesToStudents: boolean;
  appliesToTeachers: boolean;
  appliesToStaff: boolean;
};

const toDraft = (holiday: Holiday | null): Draft => ({
  id: holiday?.id ?? null,
  title: holiday?.title ?? "",
  description: holiday?.description ?? "",
  startDate: holiday?.startDate ?? "",
  endDate: holiday?.endDate ?? "",
  isRecurring: holiday?.isRecurring ?? false,
  appliesToStudents: holiday?.appliesToStudents ?? true,
  appliesToTeachers: holiday?.appliesToTeachers ?? true,
  appliesToStaff: holiday?.appliesToStaff ?? true,
});

const audienceOf = (holiday: Holiday): string => {
  const parts = [
    holiday.appliesToStudents ? "Students" : null,
    holiday.appliesToTeachers ? "Teachers" : null,
    holiday.appliesToStaff ? "Staff" : null,
  ].filter(Boolean);
  return parts.length === 3 ? "Everyone" : parts.join(", ");
};

const HolidayManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, csrfToken, globalPermissionCodes } = useAuth();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The calendar is organization-wide, so changing it needs an organization-wide grant.
  const canCreate = globalPermissionCodes.includes("calendar.create");
  const canUpdate = globalPermissionCodes.includes("calendar.update");
  const canDeactivate = globalPermissionCodes.includes("calendar.deactivate");

  const holidaysQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.holidays.year(year),
    queryFn: () => listHolidays(year, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.holidays.all() });

  const saveMutation = useMutation({
    mutationFn: (value: Draft) => {
      const input = {
        title: value.title.trim(),
        description: value.description.trim() || null,
        startDate: value.startDate,
        endDate: value.endDate || value.startDate,
        isRecurring: value.isRecurring,
        appliesToStudents: value.appliesToStudents,
        appliesToTeachers: value.appliesToTeachers,
        appliesToStaff: value.appliesToStaff,
      };
      return value.id
        ? updateHoliday(value.id, input, accessToken ?? "", requireCsrf())
        : createHoliday(input, accessToken ?? "", requireCsrf());
    },
    onSuccess: async () => {
      setError(null);
      setDraft(null);
      await refresh();
    },
    onError: (mutationError) => setError(messageOf(mutationError)),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "activate" | "deactivate" }) =>
      setHolidayStatus(id, action, accessToken ?? "", requireCsrf()),
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: (mutationError) => setError(messageOf(mutationError)),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }

  const holidays = holidaysQuery.data?.data.holidays ?? [];
  const weekly = holidaysQuery.data?.data.weeklyHolidays ?? [];

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button
              className="bg-green-600 text-white hover:bg-green-700"
              onClick={() => {
                setError(null);
                setDraft(toDraft(null));
              }}
              type="button"
            >
              Add holiday
            </Button>
          ) : undefined
        }
        description="One holiday calendar for all branches. Attendance warns when it is taken on a holiday."
        title="Holiday calendar"
      />

      <div className="flex flex-wrap items-end gap-4">
        <label className="block space-y-2 text-sm font-medium" htmlFor="holiday-year">
          <span className="block">Year</span>
          <select
            className={`${selectClassName} w-32`}
            id="holiday-year"
            onChange={(event) => setYear(Number(event.target.value))}
            value={year}
          >
            {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        {weekly.length > 0 ? (
          <p className="border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
            Weekly holiday: every{" "}
            {weekly.map((name) => `${name.charAt(0)}${name.slice(1).toLowerCase()}`).join(" and ")}
          </p>
        ) : null}
      </div>

      {error ? <ErrorState description={error} title="Holiday not saved" /> : null}

      {draft ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            saveMutation.mutate(draft);
          }}
        >
          <h2 className="font-heading text-lg font-semibold">{draft.id ? "Edit holiday" : "New holiday"}</h2>
          <div className="grid gap-4 md:grid-cols-4">
            <label className="block space-y-2 text-sm font-medium md:col-span-2" htmlFor="holiday-title">
              <span className="block">Name *</span>
              <Input
                id="holiday-title"
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                placeholder="Victory Day"
                value={draft.title}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="holiday-start">
              <span className="block">From *</span>
              <Input
                id="holiday-start"
                onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
                type="date"
                value={draft.startDate}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="holiday-end">
              <span className="block">To (leave empty for one day)</span>
              <Input
                id="holiday-end"
                min={draft.startDate || undefined}
                onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
                type="date"
                value={draft.endDate}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium md:col-span-4" htmlFor="holiday-description">
              <span className="block">Note</span>
              <Input
                id="holiday-description"
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                value={draft.description}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                checked={draft.isRecurring}
                onChange={(event) => setDraft({ ...draft, isRecurring: event.target.checked })}
                type="checkbox"
              />
              Same date every year (for example 21 February, 16 December)
            </label>
          </div>
          <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <legend className="mb-1 font-medium">Applies to</legend>
            {(
              [
                ["appliesToStudents", "Students"],
                ["appliesToTeachers", "Teachers"],
                ["appliesToStaff", "Staff"],
              ] as const
            ).map(([key, label]) => (
              <label className="flex items-center gap-2" key={key}>
                <input
                  checked={draft[key]}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })}
                  type="checkbox"
                />
                {label}
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-muted-foreground">
            Holidays that move every year (Eid, Puja) should be added for each year with that year&apos;s dates.
          </p>
          <div className="flex gap-2">
            <Button
              disabled={saveMutation.isPending || draft.title.trim().length < 2 || !draft.startDate}
              type="submit"
            >
              {saveMutation.isPending ? "Saving…" : draft.id ? "Save changes" : "Add holiday"}
            </Button>
            <Button onClick={() => setDraft(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {holidaysQuery.isPending ? (
        <LoadingState label="Loading holidays" />
      ) : holidaysQuery.isError ? (
        <ErrorState description={messageOf(holidaysQuery.error)} title="Holidays could not be loaded" />
      ) : holidays.length === 0 ? (
        <EmptyState description={`No holidays recorded for ${year} besides the weekly holiday.`} title="No holidays" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Holiday</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Applies to</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {holidays.map((holiday) => (
                <tr key={holiday.id}>
                  <td className="px-4 py-3 font-medium">
                    {holiday.title}
                    {holiday.isRecurring ? (
                      <span className="ml-2 bg-blue-100 px-1.5 py-0.5 text-xs text-blue-800">Every year</span>
                    ) : null}
                    {holiday.description ? (
                      <span className="block text-xs font-normal text-muted-foreground">{holiday.description}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {holiday.isRecurring
                      ? `${formatDate(holiday.startDate).replace(/ \d{4}$/, "")}${holiday.endDate !== holiday.startDate ? ` – ${formatDate(holiday.endDate).replace(/ \d{4}$/, "")}` : ""} (since ${holiday.startDate.slice(0, 4)})`
                      : `${formatDate(holiday.startDate)}${holiday.endDate !== holiday.startDate ? ` – ${formatDate(holiday.endDate)}` : ""}`}
                  </td>
                  <td className="px-4 py-3">{audienceOf(holiday)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        holiday.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {holiday.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => {
                            setError(null);
                            setDraft(toDraft(holiday));
                          }}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}
                      {holiday.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() => statusMutation.mutate({ id: holiday.id, action: "deactivate" })}
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Deactivate
                        </ConfirmActionButton>
                      ) : null}
                      {holiday.status !== "ACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: holiday.id, action: "activate" })}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Activate
                        </Button>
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

export { HolidayManagement };
