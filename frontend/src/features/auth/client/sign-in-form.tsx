"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormMessage } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/shared/api-error";
import { useAuth } from "./auth-provider";

const signInSchema = z.object({
  identity: z.string().trim().min(1, "Email or phone is required").max(254),
  password: z.string().min(1, "Password is required").max(1_024),
});

type SignInFormValues = z.input<typeof signInSchema>;

const SignInForm = () => {
  const router = useRouter();
  const { signIn, status } = useAuth();
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<SignInFormValues>({
    defaultValues: { identity: "", password: "" },
    resolver: zodResolver(signInSchema),
  });

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/dashboard");
    }
  }, [router, status]);

  const onSubmit = async (values: SignInFormValues): Promise<void> => {
    setSubmissionError(null);

    try {
      await signIn(values);
      router.replace("/dashboard");
    } catch (error) {
      if (error instanceof ApiError && error.code === "AUTHENTICATION_FAILED") {
        setSubmissionError("Invalid credentials or account is unavailable.");
        return;
      }

      setSubmissionError("Unable to sign in right now. Please try again.");
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-10 text-foreground">
      <section className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8">
        <p className="text-sm font-medium text-muted-foreground">School Management System ERP</p>
        <h1 className="mt-2 font-heading text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Use your registered email address or phone number.
        </p>

        {status === "expired" ? (
          <p
            className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
            role="alert"
          >
            Your session has expired. Please sign in again.
          </p>
        ) : null}
        {submissionError ? (
          <p
            className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
            role="alert"
          >
            {submissionError}
          </p>
        ) : null}
        <form className="mt-6 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div>
            <label className="text-sm font-medium" htmlFor="identity">
              Email or phone
            </label>
            <input
              id="identity"
              autoComplete="username"
              aria-describedby={errors.identity ? "identity-error" : undefined}
              aria-invalid={errors.identity ? "true" : undefined}
              className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              {...register("identity")}
            />
            <FormMessage id="identity-error" message={errors.identity?.message} />
          </div>

          <div>
            <label className="text-sm font-medium" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              aria-describedby={errors.password ? "password-error" : undefined}
              aria-invalid={errors.password ? "true" : undefined}
              className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              {...register("password")}
            />
            <FormMessage id="password-error" message={errors.password?.message} />
          </div>

          <Button className="w-full" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        {/* Password reset by e-mail or SMS is not set up yet (docs/HANDOVER_CHECKLIST.md 3.1),
            so both cases go to an administrator, who can set a temporary password. */}
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Forgot your password or need an account? Ask an administrator.
        </p>
      </section>
    </main>
  );
};

export { signInSchema, SignInForm };
export type { SignInFormValues };
