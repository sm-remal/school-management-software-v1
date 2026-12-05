import { redirect } from "next/navigation";

// This route intentionally redirects and therefore renders no UI segment.
// Opt it out of Next.js instant-navigation segment validation.
export const instant = false;

export default function Home() {
  redirect("/dashboard");
}
