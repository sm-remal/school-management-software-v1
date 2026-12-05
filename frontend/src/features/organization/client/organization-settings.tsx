"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ErrorState, LoadingState, PageHeader, PhotoBox } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  changesFrom,
  formFrom,
  formProblem,
  type OrganizationForm,
  type OrganizationProfile,
} from "../types/organization.types";
import {
  getOrganization,
  getOrganizationLogo,
  removeOrganizationLogo,
  updateOrganization,
  uploadOrganizationLogo,
} from "./organization-api";

const messageOf = (error: unknown, fallback: string): string => {
  if (error instanceof ApiError && error.code === "GLOBAL_BRANCH_SCOPE_REQUIRED") {
    return "Only a user with organization-wide access can change the organization details.";
  }
  return error instanceof ApiError ? error.message : fallback;
};

const labels: Readonly<Record<keyof OrganizationForm, string>> = {
  name: "Organization name",
  legalName: "Legal name (optional)",
  email: "Email",
  phone: "Phone",
  website: "Website",
  address: "Head office address",
};

// Organization name, contact details and logo, used on report cards, admit
// cards and printed reports. Each branch's address and phone are on the
// Branch management page.
const OrganizationSettings = () => {
  const { accessToken, csrfToken, globalPermissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<OrganizationForm | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit = globalPermissionCodes.includes("system-settings.update");

  const profileQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.organization.profile(),
    queryFn: () => getOrganization(accessToken ?? ""),
  });

  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.organization.profile() });

  const saveMutation = useMutation({
    mutationFn: (input: { profile: OrganizationProfile; form: OrganizationForm }) =>
      updateOrganization(changesFrom(input.profile, input.form), accessToken ?? "", requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setForm(null);
      setError(null);
      setNotice("Saved.");
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The details could not be saved.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (profileQuery.isPending) return <LoadingState label="Loading organization details" />;
  if (profileQuery.isError) {
    return (
      <ErrorState
        description={messageOf(profileQuery.error, "Please try again.")}
        title="Organization details could not be loaded"
      />
    );
  }

  const profile = profileQuery.data.data;
  const current = form ?? formFrom(profile);
  const changes = changesFrom(profile, current);
  const problem = formProblem(current);
  const dirty = Object.keys(changes).length > 0;

  return (
    <section className="space-y-6">
      <PageHeader
        description="The name, contact details and logo printed on report cards, admit cards and reports."
        title="Organization"
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!problem && dirty) saveMutation.mutate({ profile, form: current });
          }}
        >
          {(Object.keys(labels) as (keyof OrganizationForm)[]).map((field) => (
            <label className="block space-y-2 text-sm font-medium" htmlFor={`org-${field}`} key={field}>
              <span className="block">{labels[field]}</span>
              <Input
                disabled={!canEdit}
                id={`org-${field}`}
                onChange={(event) => {
                  setNotice(null);
                  setForm({ ...current, [field]: event.target.value });
                }}
                value={current[field]}
              />
            </label>
          ))}
          {error ? <ErrorState description={error} title="Not saved" /> : null}
          {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
          {canEdit ? (
            <div className="flex items-center gap-3">
              <Button disabled={!dirty || problem !== null || saveMutation.isPending} type="submit">
                {saveMutation.isPending ? "Saving…" : "Save"}
              </Button>
              {dirty && problem ? <span className="text-sm text-destructive">{problem}</span> : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Only a user with organization-wide access can change these details.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Each branch&apos;s address and phone number are set on{" "}
            <Link className="underline" href="/branches">
              Branch management
            </Link>
            .
          </p>
        </form>

        <div className="space-y-2">
          <p className="text-sm font-medium">Logo</p>
          <PhotoBox
            fetchPhoto={() => getOrganizationLogo(accessToken)}
            name={profile.name}
            onChanged={refresh}
            photoFileId={profile.logoVersion}
            queryKey={["organization", "logo", profile.logoVersion]}
            remove={canEdit ? () => removeOrganizationLogo(accessToken, requireCsrf()) : undefined}
            upload={canEdit ? (file) => uploadOrganizationLogo(file, accessToken, requireCsrf()) : undefined}
          />
          <p className="text-xs text-muted-foreground">
            PNG, JPEG or WebP. A square or wide logo on a white or transparent background prints best.
          </p>
        </div>
      </div>
    </section>
  );
};

export { OrganizationSettings };
