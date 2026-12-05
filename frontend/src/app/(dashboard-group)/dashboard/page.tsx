import { DashboardHome } from "@/features/dashboard";

// The parent shell restores a browser session before rendering protected content.
export const instant = false;

export default function DashboardPage() {
  return <DashboardHome />;
}
