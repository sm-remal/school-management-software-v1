"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Input } from "@/components/ui/input";
import { accountingMessage } from "@/features/accounting/client/accounting-shared";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  counted,
  hasOwnWords,
  partsText,
  smsParts,
  statusLabels,
  unknownWords,
  waitingOf,
} from "../types/sms.types";
import { type BulkAudience, cancelCampaign, listCampaigns, previewBulk, sendBulk } from "./sms-api";

// Bulk SMS (step 12c): one text written by hand to the guardians of chosen
// classes, the teachers and/or the staff of a branch. Each number gets it
// once. See docs/SMS.md#bulk-sms.

const textareaClassName =
  "block min-h-24 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(
    new Date(iso),
  );

const BulkComposer = ({
  accessToken,
  branchId,
  requireCsrf,
}: Readonly<{ accessToken: string; branchId: string; requireCsrf: () => string }>) => {
  const queryClient = useQueryClient();
  const [guardians, setGuardians] = useState(true);
  const [allClasses, setAllClasses] = useState(true);
  const [classIds, setClassIds] = useState<readonly string[]>([]);
  const [teachers, setTeachers] = useState(false);
  const [staff, setStaff] = useState(false);
  const [name, setName] = useState("");
  const [body, setBody] = useState("{schoolName}: ");
  const textRef = useRef<HTMLTextAreaElement>(null);
  // Puts {word} where the cursor is (or at the end) and keeps the cursor after it.
  const insertWord = (word: "schoolName" | "branchName") => {
    const box = textRef.current;
    const token = `{${word}}`;
    const start = box ? box.selectionStart : body.length;
    const end = box ? box.selectionEnd : body.length;
    const next = `${body.slice(0, start)}${token}${body.slice(end)}`.slice(0, 459);
    setDone(null);
    setBody(next);
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const classesQuery = useQuery({
    queryKey: queryKeys.classes.list(branchId),
    queryFn: () => listClasses(branchId, accessToken),
  });
  const audience: BulkAudience = {
    guardians,
    classIds: guardians && !allClasses ? classIds : [],
    sectionIds: [],
    teachers,
    staff,
  };
  const anyone = guardians || teachers || staff;
  const classesOk = !guardians || allClasses || classIds.length > 0;
  const previewQuery = useQuery({
    // Who it reaches depends only on the audience; the text is counted here.
    queryKey: ["sms", "bulk-preview", branchId, JSON.stringify(audience)],
    queryFn: () => previewBulk(branchId, audience, "", accessToken, requireCsrf()),
    enabled: anyone && classesOk,
  });
  const unknown = unknownWords(body, ["schoolName", "branchName"]);
  const sendMutation = useMutation({
    mutationFn: () => sendBulk(branchId, { audience, body: body.trim(), name: name.trim() || null }, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setError(null);
      setDone(
        `${counted(response.data.queued, "SMS", "SMS")} queued${response.data.withoutNumber ? `; ${response.data.withoutNumber} without a valid number left out` : ""}. The list below updates by itself until they are sent.`,
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.sms.all() });
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The SMS could not be sent.")),
  });
  const preview = previewQuery.data?.data;
  const parts = smsParts(body);
  // The text must say something beyond {schoolName} and {branchName}.
  const hasMessage = hasOwnWords(body);
  const numbers = preview?.numbers ?? 0;
  const ready = anyone && classesOk && unknown.length === 0 && hasMessage && numbers > 0;

  return (
    <section className="space-y-4 border border-border bg-card p-4">
      <h2 className="font-medium">New Bulk SMS</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <fieldset className="space-y-2 text-sm">
          <legend className="font-medium">Send to</legend>
          <label className="flex items-center gap-2" htmlFor="bulk-guardians">
            <input checked={guardians} id="bulk-guardians" onChange={(event) => setGuardians(event.target.checked)} type="checkbox" />
            Guardians (main guardian of each active student)
          </label>
          <label className="flex items-center gap-2" htmlFor="bulk-teachers">
            <input checked={teachers} id="bulk-teachers" onChange={(event) => setTeachers(event.target.checked)} type="checkbox" />
            Teachers
          </label>
          <label className="flex items-center gap-2" htmlFor="bulk-staff">
            <input checked={staff} id="bulk-staff" onChange={(event) => setStaff(event.target.checked)} type="checkbox" />
            Staff
          </label>
        </fieldset>
        {guardians ? (
          <fieldset className="space-y-2 text-sm md:col-span-2">
            <legend className="font-medium">Guardians of</legend>
            <label className="flex items-center gap-2" htmlFor="bulk-all-classes">
              <input checked={allClasses} id="bulk-all-classes" onChange={(event) => setAllClasses(event.target.checked)} type="checkbox" />
              Every class
            </label>
            {allClasses ? null : classesQuery.isPending ? (
              <LoadingState label="Loading classes" />
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {(classesQuery.data?.data ?? [])
                  .filter((entry) => entry.status === "ACTIVE")
                  .map((entry) => (
                    <label className="flex items-center gap-1" htmlFor={`bulk-class-${entry.id}`} key={entry.id}>
                      <input
                        checked={classIds.includes(entry.id)}
                        id={`bulk-class-${entry.id}`}
                        onChange={(event) =>
                          setClassIds(
                            event.target.checked ? [...classIds, entry.id] : classIds.filter((id) => id !== entry.id),
                          )
                        }
                        type="checkbox"
                      />
                      {entry.name}
                    </label>
                  ))}
              </div>
            )}
            {classesOk ? null : <p className="text-xs text-destructive">Choose at least one class.</p>}
          </fieldset>
        ) : null}
      </div>
      <Field id="bulk-name" label="Name for the record (optional)">
        <Input id="bulk-name" maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Winter holiday notice" value={name} />
      </Field>
      <textarea
        aria-label="SMS text"
        className={textareaClassName}
        maxLength={459}
        onChange={(event) => {
          setDone(null);
          setBody(event.target.value);
        }}
        ref={textRef}
        value={body}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Add where the cursor is:</span>
        {(["schoolName", "branchName"] as const).map((word) => (
          <button
            className="border border-border bg-muted/50 px-2 py-0.5 font-mono text-xs hover:bg-muted"
            key={word}
            onClick={() => insertWord(word)}
            title={word === "schoolName" ? "The institution's name" : "This branch's name"}
            type="button"
          >
            {`{${word}}`}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {partsText(parts)} before {"{schoolName}"} and {"{branchName}"} are filled in. English fits 160 characters in one
        SMS, Bangla 70.
      </p>
      {unknown.length > 0 ? (
        <p className="text-sm text-destructive">Not known here: {unknown.map((word) => `{${word}}`).join(", ")}</p>
      ) : null}
      {hasMessage ? null : (
        <p className="text-sm text-amber-700">Write the message after {"{schoolName}: "}; a name alone says nothing.</p>
      )}
      {preview ? (
        <p className="text-sm">
          {counted(preview.people, "person", "people")} found ·{" "}
          <span className="font-medium">{counted(preview.numbers, "number")} will get it</span>
          {preview.duplicates
            ? ` · ${preview.duplicates} ${preview.duplicates === 1 ? "shares a number" : "share numbers"} with others`
            : ""}
          {preview.withoutNumber
            ? ` · ${preview.withoutNumber} ${preview.withoutNumber === 1 ? "has no valid number and is" : "have no valid number and are"} left out`
            : ""}{" "}
          · about {counted(parts.parts * preview.numbers, "SMS", "SMS")} in all
          {preview.numbers > preview.limit ? ` — more than ${preview.limit}; choose fewer classes` : ""}
        </p>
      ) : null}
      {previewQuery.isError ? (
        <ErrorState description={accountingMessage(previewQuery.error, "Please try again.")} title="Could not count" />
      ) : null}
      {error ? <ErrorState description={error} title="Not sent" /> : null}
      {done ? <p className="text-sm text-emerald-700">{done}</p> : null}
      <ConfirmActionButton
        confirmLabel="Yes, send"
        confirmMessage={`Send this SMS to ${counted(numbers, "number")}? It cannot be taken back once sent; waiting messages can still be cancelled below.`}
        disabled={!ready || sendMutation.isPending || numbers > (preview?.limit ?? 0)}
        onConfirm={() => sendMutation.mutate()}
        type="button"
      >
        Send to {counted(numbers, "number")}
      </ConfirmActionButton>
    </section>
  );
};

const CampaignList = ({
  accessToken,
  branchId,
  requireCsrf,
  canSend,
}: Readonly<{ accessToken: string; branchId: string; requireCsrf: () => string; canSend: boolean }>) => {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const campaignsQuery = useQuery({
    queryKey: ["sms", "campaigns", branchId],
    queryFn: () => listCampaigns(branchId, accessToken),
    // While any message still waits, look again every 15 seconds.
    refetchInterval: (query) =>
      query.state.data?.data.some((campaign) => waitingOf(campaign.counts) > 0) ? 15_000 : false,
  });
  const cancelMutation = useMutation({
    mutationFn: (campaignId: string) => cancelCampaign(branchId, campaignId, accessToken, requireCsrf()),
    onSuccess: async () => {
      setError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.sms.all() });
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "Not cancelled.")),
  });

  if (campaignsQuery.isPending) return <LoadingState label="Loading Bulk SMS sent before" />;
  if (campaignsQuery.isError) {
    return <ErrorState description={accountingMessage(campaignsQuery.error, "Please try again.")} title="Could not load" />;
  }
  const campaigns = campaignsQuery.data.data;
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold tracking-tight">Sent before</h2>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {campaigns.length === 0 ? (
        <EmptyState description="Bulk SMS appear here once sent." title="None yet" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-3">When</th>
                <th className="px-3 py-3">Name and text</th>
                <th className="px-3 py-3">By</th>
                <th className="px-3 py-3">Numbers</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {campaigns.map((campaign) => {
                const waiting = waitingOf(campaign.counts);
                return (
                  <tr key={campaign.id}>
                    <td className="whitespace-nowrap px-3 py-2">{when(campaign.createdAt)}</td>
                    <td className="max-w-md px-3 py-2">
                      <span className="font-medium">{campaign.name}</span>
                      <span className="block text-xs text-muted-foreground">{campaign.body}</span>
                    </td>
                    <td className="px-3 py-2">{campaign.createdByName ?? "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{campaign.totalRecipients}</td>
                    <td className="px-3 py-2 text-xs">
                      {(["SENT", "QUEUED", "FAILED", "CANCELLED"] as const)
                        .filter((status) => (campaign.counts[status] ?? 0) > 0)
                        .map((status) => `${statusLabels[status]} ${campaign.counts[status]}`)
                        .join(" · ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canSend && waiting > 0 ? (
                        <ConfirmActionButton
                          confirmLabel="Yes, cancel"
                          confirmMessage={`Cancel the ${waiting} message(s) still waiting?`}
                          disabled={cancelMutation.isPending}
                          onConfirm={() => cancelMutation.mutate(campaign.id)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Cancel waiting
                        </ConfirmActionButton>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const SmsBulk = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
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
  const canSend = permissionCodes.includes("communication.create");

  return (
    <section className="space-y-6">
      <PageHeader
        description="One text to many people of a branch. No SMS goes out between 21:00 and 08:00; those wait until morning."
        title="Bulk SMS"
      />
      <div className="w-full max-w-xs">
        <Field id="bulk-branch" label="Branch">
          <select className={selectClassName} id="bulk-branch" onChange={(event) => setSelected(event.target.value)} value={branchId}>
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {canSend ? <BulkComposer accessToken={accessToken} branchId={branchId} key={branchId} requireCsrf={requireCsrf} /> : null}
      <CampaignList accessToken={accessToken} branchId={branchId} canSend={canSend} key={`list-${branchId}`} requireCsrf={requireCsrf} />
    </section>
  );
};

export { SmsBulk };
