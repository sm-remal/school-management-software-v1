import { getOrganizationLogo } from "@/features/organization/client/organization-api";
import { apiClient } from "@/lib/client/api-client";
import { ApiError } from "@/lib/shared/api-error";
import { type ReportCards, reportCardHtml } from "../types/report-card.types";

type ReportCardKey = Readonly<{ branchId: string; academicYearId: string; classId: string }>;
type ReportCardFilter = Readonly<{ sectionId?: string | null; studentId?: string | null }>;

const getReportCards = (key: ReportCardKey, filter: ReportCardFilter, token: string) => {
  const query = new URLSearchParams();
  if (filter.sectionId) query.set("sectionId", filter.sectionId);
  if (filter.studentId) query.set("studentId", filter.studentId);
  const search = query.size > 0 ? `?${query.toString()}` : "";
  return apiClient.get<ReportCards>(
    `/report-cards/branches/${key.branchId}/years/${key.academicYearId}/classes/${key.classId}${search}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
};

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// The organization logo as a data URL, so the print page needs no request.
// A missing logo (404) prints the card without one.
const logoDataUrl = async (token: string): Promise<string | null> => {
  try {
    return await dataUrlOf(await getOrganizationLogo(token));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};

// Opens the print window at once (still inside the click, so pop-up blockers
// allow it), then loads the cards and the logo and writes the page into it.
// Returns how many cards were printed and who was left out for unpaid fees.
const printReportCards = async (
  key: ReportCardKey,
  filter: ReportCardFilter,
  token: string,
): Promise<{ printed: number; withheld: ReportCards["withheld"] }> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError("Allow pop-ups for this site to print report cards.", { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write("<p style='font-family: Arial, sans-serif'>Preparing report cards…</p>");
  try {
    const [response, logo] = await Promise.all([getReportCards(key, filter, token), logoDataUrl(token)]);
    const withheld = response.data.withheld ?? [];
    if (response.data.cards.length === 0) {
      view.close();
      return { printed: 0, withheld };
    }
    view.document.open();
    view.document.write(reportCardHtml(response.data, logo));
    view.document.close();
    await Promise.all(
      Array.from(view.document.images).map((image) =>
        image.complete
          ? null
          : new Promise((resolve) => {
              image.addEventListener("load", resolve, { once: true });
              image.addEventListener("error", resolve, { once: true });
            }),
      ),
    );
    view.focus();
    view.print();
    return { printed: response.data.cards.length, withheld };
  } catch (error) {
    view.close();
    throw error;
  }
};

export { getReportCards, printReportCards };
export type { ReportCardFilter, ReportCardKey };
