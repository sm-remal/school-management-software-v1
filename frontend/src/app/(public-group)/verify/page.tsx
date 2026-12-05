import type { Metadata } from "next";
import { VerifyPage } from "@/features/verification";
import { initialQuery } from "@/features/verification/types/verification.types";

export const metadata: Metadata = { title: "Check a document" };

export const instant = false;

// Public: no sign-in. A QR link (?code=… or ?number=…&id=…) starts a check at once.
export default async function VerifyRoute({ searchParams }: PageProps<"/verify">) {
  return <VerifyPage initial={initialQuery(await searchParams)} />;
}
