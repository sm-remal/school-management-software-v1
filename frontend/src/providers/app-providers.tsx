"use client";

import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/features/auth/client/auth-provider";
import { QueryProvider } from "./query-provider";

type AppProvidersProps = Readonly<{
  children: ReactNode;
}>;

const AppProviders = ({ children }: AppProvidersProps) => (
  <TooltipProvider>
    <QueryProvider>
      <AuthProvider>{children}</AuthProvider>
    </QueryProvider>
  </TooltipProvider>
);

export { AppProviders };
export type { AppProvidersProps };
