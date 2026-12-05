import type { ReactNode } from "react";
import { ProtectedDashboardShell } from "@/features/dashboard";

type DashboardLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  return <ProtectedDashboardShell>{children}</ProtectedDashboardShell>;
}
