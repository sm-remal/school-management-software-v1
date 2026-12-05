import { BranchManagement } from "@/features/branches";

// The interactive branch-management screen depends on the restored browser session.
export const instant = false;

export default function BranchesPage() {
  return <BranchManagement />;
}
