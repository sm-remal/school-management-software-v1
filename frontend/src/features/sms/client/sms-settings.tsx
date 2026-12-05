"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountingMessage } from "@/features/accounting/client/accounting-shared";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { eventHints, eventLabels, partsText, type SmsTemplate, smsParts, unknownWords } from "../types/sms.types";
import { getStatus, listTemplates, sendTest, updateTemplate } from "./sms-api";

// SMS settings (step 12a): the seven automatic messages and a test box.
// Templates are the same for every branch. See docs/SMS.md.

const textareaClassName =
  "block min-h-24 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

type Session = Readonly<{ accessToken: string; requireCsrf: () => string; canUpdate: boolean }>;

const TemplateEditor = ({ template, accessToken, requireCsrf, canUpdate }: Session & Readonly<{ template: SmsTemplate }>) => {
  const queryClient = useQueryClient();
  const [body, setBody] = useState(template.body);
  const textRef = useRef<HTMLTextAreaElement>(null);
  // Puts {word} where the cursor is (or at the end) and keeps the cursor after it.
  const insertWord = (word: string) => {
    const box = textRef.current;
    const token = `{${word}}`;
    const start = box ? box.selectionStart : body.length;
    const end = box ? box.selectionEnd : body.length;
    setSaved(false);
    setBody(`${body.slice(0, start)}${token}${body.slice(end)}`.slice(0, 459));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const unknown = unknownWords(body, template.placeholders);
  const changed = body.trim() !== template.body;

  const saveMutation = useMutation({
    mutationFn: (changes: { body?: string; isActive?: boolean }) =>
      updateTemplate(template.event, changes, accessToken, requireCsrf()),
    onSuccess: async () => {
      setError(null);
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: queryKeys.sms.templates() });
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The template could not be saved.")),
  });

  return (
    <section className={`space-y-3 border p-4 ${template.isActive ? "border-emerald-600 bg-card" : "border-border bg-card"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium">{eventLabels[template.event]}</h3>
          <p className="text-xs text-muted-foreground">{eventHints[template.event]}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={template.isActive ? "text-sm font-medium text-emerald-700" : "text-sm text-muted-foreground"}>
            {template.isActive ? "On" : "Off"}
          </span>
          {canUpdate ? (
            <Button
              disabled={saveMutation.isPending}
              onClick={() => {
                setSaved(false);
                saveMutation.mutate({ isActive: !template.isActive });
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              {template.isActive ? "Switch off" : "Switch on"}
            </Button>
          ) : null}
        </div>
      </div>
      <textarea
        aria-label={`${eventLabels[template.event]} text`}
        className={textareaClassName}
        disabled={!canUpdate}
        maxLength={459}
        onChange={(event) => {
          setSaved(false);
          setBody(event.target.value);
        }}
        ref={textRef}
        value={body}
      />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">{partsText(smsParts(body))} (before the words are filled in)</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs text-muted-foreground">Add where the cursor is:</span>
        {template.placeholders.map((name) => (
          <button
            className="border border-border bg-muted/50 px-2 py-0.5 font-mono text-xs hover:bg-muted"
            disabled={!canUpdate}
            key={name}
            onClick={() => insertWord(name)}
            type="button"
          >
            {`{${name}}`}
          </button>
        ))}
      </div>
      {unknown.length > 0 ? (
        <p className="text-sm text-destructive">Not known here: {unknown.map((name) => `{${name}}`).join(", ")}</p>
      ) : null}
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      {saved && !changed ? <p className="text-sm text-emerald-700">Saved.</p> : null}
      {canUpdate ? (
        <div className="flex gap-2">
          <Button
            disabled={!changed || unknown.length > 0 || body.trim() === "" || saveMutation.isPending}
            onClick={() => saveMutation.mutate({ body: body.trim() })}
            size="sm"
            type="button"
          >
            Save text
          </Button>
          <Button disabled={!changed} onClick={() => setBody(template.body)} size="sm" type="button" variant="outline">
            Undo
          </Button>
        </div>
      ) : null}
    </section>
  );
};

const TestBox = ({ accessToken, requireCsrf }: Omit<Session, "canUpdate">) => {
  const { assignedBranches } = useAuth();
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState(assignedBranches[0]?.id ?? "");
  const [phone, setPhone] = useState("");
  const [body, setBody] = useState("School Management System: this is a test SMS.");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: queryKeys.sms.status(branchId),
    queryFn: () => getStatus(branchId, accessToken),
    enabled: branchId !== "",
  });
  const sendMutation = useMutation({
    mutationFn: () => sendTest(branchId, phone, body.trim(), accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setError(null);
      setResult(`Queued for ${response.data.recipient}. See it in the SMS log.`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.sms.all() });
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The test SMS could not be queued.")),
  });
  const status = statusQuery.data?.data;

  return (
    <section className="space-y-3 border border-border bg-card p-4">
      <h2 className="font-medium">Send a test SMS</h2>
      {status ? (
        <p className="text-sm text-muted-foreground">
          {status.sending
            ? status.provider === "test"
              ? "Test mode: messages are marked sent in the log but no SMS leaves the server, until an SMS company is set up."
              : `Sending through ${status.provider}.`
            : "Sending is off on the server (SMS_PROVIDER=off): messages wait in the queue."}{" "}
          No SMS goes out between {status.quietHours} (Dhaka); those wait until morning.
          {status.quietNow ? " It is quiet time now." : ""}
        </p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        <Field id="sms-test-branch" label="Branch (for the log)">
          <select className={selectClassName} id="sms-test-branch" onChange={(event) => setBranchId(event.target.value)} value={branchId}>
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="sms-test-phone" label="Mobile number">
          <Input
            id="sms-test-phone"
            inputMode="tel"
            maxLength={20}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="01712345678"
            value={phone}
          />
        </Field>
      </div>
      <textarea
        aria-label="Test SMS text"
        className={textareaClassName}
        maxLength={459}
        onChange={(event) => setBody(event.target.value)}
        value={body}
      />
      <p className="text-xs text-muted-foreground">{partsText(smsParts(body))}</p>
      {error ? <ErrorState description={error} title="Not sent" /> : null}
      {result ? <p className="text-sm text-emerald-700">{result}</p> : null}
      <Button
        disabled={phone.trim() === "" || body.trim() === "" || branchId === "" || sendMutation.isPending}
        onClick={() => sendMutation.mutate()}
        type="button"
      >
        Send test SMS
      </Button>
    </section>
  );
};

const SmsSettings = () => {
  const { accessToken, csrfToken, permissionCodes } = useAuth();
  const templatesQuery = useQuery({
    queryKey: queryKeys.sms.templates(),
    queryFn: () => listTemplates(accessToken ?? ""),
    enabled: Boolean(accessToken),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const canUpdate = permissionCodes.includes("communication.update");
  const canCreate = permissionCodes.includes("communication.create");

  return (
    <section className="space-y-6">
      <PageHeader
        description="The automatic SMS messages, the same for every branch. Each can be switched on or off; all start off until an SMS company is chosen."
        title="SMS settings"
      />
      {canCreate ? <TestBox accessToken={accessToken} requireCsrf={requireCsrf} /> : null}
      <div className="space-y-2">
        <h2 className="font-heading text-lg font-semibold tracking-tight">Automatic messages</h2>
        <p className="text-sm text-muted-foreground">
          Words in braces such as {"{studentName}"} are filled in for each message; click one to add it. English text
          fits 160 characters in one SMS.
          {canUpdate ? "" : " Changing them needs access to all branches."}
        </p>
      </div>
      {templatesQuery.isPending ? <LoadingState label="Loading templates" /> : null}
      {templatesQuery.isError ? (
        <ErrorState description={accountingMessage(templatesQuery.error, "Please try again.")} title="Templates could not be loaded" />
      ) : null}
      {templatesQuery.data?.data.length === 0 ? (
        <EmptyState description="The templates are added by the database migration." title="No templates" />
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {templatesQuery.data?.data.map((template) => (
          <TemplateEditor
            accessToken={accessToken}
            canUpdate={canUpdate}
            key={template.id}
            requireCsrf={requireCsrf}
            template={template}
          />
        ))}
      </div>
    </section>
  );
};

export { SmsSettings };
