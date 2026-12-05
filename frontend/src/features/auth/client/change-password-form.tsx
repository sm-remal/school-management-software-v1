"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ErrorState, FormMessage, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/shared/api-error";
import { changeOwnPassword } from "./auth-api";
import { useAuth } from "./auth-provider";

// Mirrors the server policy for instant feedback; the server remains the authority.
const MIN_LENGTH = 10;
const MAX_BYTES = 72;

const changePasswordFormSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z
      .string()
      .min(MIN_LENGTH, `Use at least ${MIN_LENGTH} characters`)
      .refine((value) => new TextEncoder().encode(value).length <= MAX_BYTES, {
        message: "This password is too long",
      }),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "The two new passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: "Choose a password different from the current one",
    path: ["newPassword"],
  });

type ChangePasswordFormValues = z.input<typeof changePasswordFormSchema>;

// Prefers the specific validation message the server sends with a 400.
const serverMessage = (error: unknown): string => {
  if (!(error instanceof ApiError)) {
    return "The password could not be changed. Please try again.";
  }
  const issues = (error.details as { issues?: { message?: string }[] } | undefined)?.issues;
  return issues?.[0]?.message ?? error.message;
};

const ChangePasswordForm = () => {
  const router = useRouter();
  const { accessToken, csrfToken, reloadSession, user } = useAuth();
  const [showPasswords, setShowPasswords] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wasRequired = user?.mustChangePassword ?? false;

  const form = useForm<ChangePasswordFormValues>({
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    resolver: zodResolver(changePasswordFormSchema),
  });
  const errors = form.formState.errors;

  const mutation = useMutation({
    mutationFn: (values: ChangePasswordFormValues) => {
      if (!accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      }
      return changeOwnPassword(
        { currentPassword: values.currentPassword, newPassword: values.newPassword },
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async (response) => {
      setError(null);
      form.reset();
      const others = response.data.revokedSessions;
      setDone(
        others > 0
          ? `Password changed. You were signed out on ${others} other device${others === 1 ? "" : "s"}.`
          : "Password changed.",
      );
      // Picks up mustChangePassword = false from the server.
      await reloadSession();
      if (wasRequired) {
        router.replace("/dashboard");
      }
    },
    onError: (mutationError) => {
      setDone(null);
      if (mutationError instanceof ApiError && mutationError.code === "CURRENT_PASSWORD_INCORRECT") {
        form.setError("currentPassword", { message: mutationError.message });
        return;
      }
      setError(serverMessage(mutationError));
    },
  });

  const field = (
    name: keyof ChangePasswordFormValues,
    label: string,
    autoComplete: "current-password" | "new-password",
  ) => (
    <label className="block space-y-2 text-sm font-medium" htmlFor={`password-${name}`}>
      <span className="block">{label}</span>
      <Input
        autoComplete={autoComplete}
        id={`password-${name}`}
        type={showPasswords ? "text" : "password"}
        {...form.register(name)}
      />
      <FormMessage id={`password-${name}-error`} message={errors[name]?.message} />
    </label>
  );

  return (
    <section className="max-w-xl space-y-6">
      <PageHeader
        description={
          wasRequired
            ? "Your account uses a temporary password. Choose your own password to continue."
            : "Choose a new password for your account. Other devices will be signed out."
        }
        title="Change password"
      />

      {done ? (
        <div className="border border-green-300 bg-green-50 p-4 text-sm text-green-900" role="status">
          {done}
        </div>
      ) : null}
      {error ? <ErrorState description={error} title="Password not changed" /> : null}

      <form
        className="space-y-4 border border-border bg-card p-5"
        noValidate
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        {field("currentPassword", "Current password", "current-password")}
        {field("newPassword", "New password", "new-password")}
        {field("confirmPassword", "Repeat new password", "new-password")}
        <label className="flex items-center gap-2 text-sm" htmlFor="password-show">
          <input
            checked={showPasswords}
            id="password-show"
            onChange={(event) => setShowPasswords(event.target.checked)}
            type="checkbox"
          />
          Show passwords
        </label>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>At least {MIN_LENGTH} characters. A few words together are easy to remember and strong.</li>
          <li>Do not use common passwords, your email, or your phone number.</li>
        </ul>
        <Button disabled={mutation.isPending} type="submit">
          {mutation.isPending ? "Saving…" : "Change password"}
        </Button>
      </form>
    </section>
  );
};

export { ChangePasswordForm, changePasswordFormSchema };
export type { ChangePasswordFormValues };
