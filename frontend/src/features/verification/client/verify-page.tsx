"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/shared/api-error";
import {
  displayDate,
  kindLabels,
  statusText,
  type VerifyQuery,
  type VerifyResult,
} from "../types/verification.types";
import { getPublicLogo, getPublicOrganization, verifyDocument } from "./verify-api";

// Public page: anyone can check a printed certificate, TC or ID card. It shows
// only what proves the document (see docs/VERIFICATION.md).

type Mode = "code" | "number";

const errorMessage = (error: unknown): string => {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Too many checks. Please wait a minute and try again.";
    return error.message;
  }
  return "The check could not be done. Please try again.";
};

const Row = ({ label, value }: Readonly<{ label: string; value: string | null }>) =>
  value ? (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  ) : null;

const ResultCard = ({ result }: Readonly<{ result: VerifyResult }>) => {
  const status = statusText[result.status];
  return (
    <section
      aria-live="polite"
      className={`space-y-3 rounded-lg border-2 p-5 ${status.good ? "border-green-700" : "border-red-700"}`}
    >
      <div>
        <p className={`text-xl font-semibold ${status.good ? "text-green-800" : "text-red-800"}`}>{status.title}</p>
        <p className="text-sm text-muted-foreground">{status.note}</p>
      </div>
      <dl className="text-sm">
        <Row label="Document" value={kindLabels[result.kind]} />
        <Row label="Number" value={result.number} />
        <Row label="Issued on" value={displayDate(result.issueDate)} />
        <Row label="Issued to" value={result.holderName} />
        <Row label="Details" value={result.detail} />
        <Row label="Valid until" value={result.validUntil ? displayDate(result.validUntil) : null} />
        <Row label="Issued by" value={[result.organizationName, result.branchName].filter(Boolean).join(", ")} />
      </dl>
      <p className="text-xs text-muted-foreground">
        Compare these details with the paper. If anything differs, contact the institution.
      </p>
    </section>
  );
};

const VerifyPage = ({ initial }: Readonly<{ initial: VerifyQuery | null }>) => {
  const [mode, setMode] = useState<Mode>(initial && "number" in initial ? "number" : "code");
  const [code, setCode] = useState(initial && "code" in initial ? initial.code : "");
  const [number, setNumber] = useState(initial && "number" in initial ? initial.number : "");
  const [id, setId] = useState(initial && "id" in initial ? initial.id : "");
  const mutation = useMutation({ mutationFn: (query: VerifyQuery) => verifyDocument(query) });
  const started = useRef(false);
  // The institution's name and logo; the page works without them.
  const organizationQuery = useQuery({
    queryKey: ["public-organization"],
    queryFn: getPublicOrganization,
    retry: false,
    staleTime: 10 * 60_000,
  });
  const organization = organizationQuery.data?.data;
  const logoQuery = useQuery({
    enabled: organization?.hasLogo === true,
    queryKey: ["public-organization", "logo", organization?.logoVersion ?? ""],
    queryFn: getPublicLogo,
    retry: false,
    staleTime: 10 * 60_000,
  });

  // A link from a QR code (/verify?code=… or ?number=…&id=…) checks at once.
  useEffect(() => {
    if (initial && !started.current) {
      started.current = true;
      mutation.mutate(initial);
    }
  }, [initial, mutation]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode === "code") {
      if (code.trim()) mutation.mutate({ code: code.trim() });
    } else if (number.trim() && id.trim()) {
      mutation.mutate({ number: number.trim(), id: id.trim() });
    }
  };

  return (
    <main className="flex min-h-screen justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-lg space-y-6">
        <header className="space-y-1">
          <div className="flex items-center gap-3">
            {logoQuery.data ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL from the public logo route
              <img alt="" className="h-12 w-12 object-contain" src={logoQuery.data} />
            ) : null}
            <p className="text-sm font-medium text-muted-foreground">
              {organization?.name ?? "School Management System Education Family"}
            </p>
          </div>
          <h1 className="font-heading text-2xl font-semibold">Check a document</h1>
          <p className="text-sm text-muted-foreground">
            Check that a certificate, transfer certificate or ID card was really issued by the institution.
          </p>
        </header>

        <div className="flex gap-2" role="tablist">
          {(
            [
              ["code", "Certificate code"],
              ["number", "Number and ID"],
            ] as const
          ).map(([value, label]) => (
            <Button
              aria-selected={mode === value}
              key={value}
              onClick={() => {
                setMode(value);
                mutation.reset();
              }}
              role="tab"
              type="button"
              variant={mode === value ? "default" : "outline"}
            >
              {label}
            </Button>
          ))}
        </div>

        <form className="space-y-4 rounded-lg border border-border bg-card p-5" onSubmit={submit}>
          {mode === "code" ? (
            <label className="block space-y-2 text-sm font-medium" htmlFor="verify-code">
              <span>Verification code</span>
              <Input
                autoComplete="off"
                id="verify-code"
                maxLength={20}
                onChange={(event) => setCode(event.target.value)}
                placeholder="8 letters at the bottom of a testimonial or studentship certificate"
                value={code}
              />
            </label>
          ) : (
            <>
              <label className="block space-y-2 text-sm font-medium" htmlFor="verify-number">
                <span>TC or ID card number</span>
                <Input
                  autoComplete="off"
                  id="verify-number"
                  maxLength={30}
                  onChange={(event) => setNumber(event.target.value)}
                  placeholder="For example TC-2026-0001 or IDC-2026-0001"
                  value={number}
                />
              </label>
              <label className="block space-y-2 text-sm font-medium" htmlFor="verify-id">
                <span>Student ID or employee number</span>
                <Input
                  autoComplete="off"
                  id="verify-id"
                  maxLength={40}
                  onChange={(event) => setId(event.target.value)}
                  placeholder="As printed on the document"
                  value={id}
                />
              </label>
            </>
          )}
          <Button disabled={mutation.isPending} type="submit">
            {mutation.isPending ? "Checking…" : "Check"}
          </Button>
        </form>

        {mutation.isError ? <ErrorState description={errorMessage(mutation.error)} title="Not found" /> : null}
        {mutation.data ? <ResultCard result={mutation.data.data} /> : null}
      </div>
    </main>
  );
};

export { VerifyPage };
