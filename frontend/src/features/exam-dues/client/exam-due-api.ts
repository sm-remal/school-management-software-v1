import { getOrganizationLogo } from "@/features/organization/client/organization-api";
import { getStudentPhoto } from "@/features/students/client/student-api";
import { apiClient } from "@/lib/client/api-client";
import { ApiError } from "@/lib/shared/api-error";
import { type AdmitCardSheet, admitCardsHtml, type IssuedCards, type WaiveInput } from "../types/exam-due.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const examPath = (branchId: string, examId: string) => `/exam-dues/branches/${branchId}/exams/${examId}`;

type CardChoice = Readonly<{ sectionId?: string; studentIds?: readonly string[] }>;

const getAdmitCards = (branchId: string, examId: string, token: string) =>
  apiClient.get<AdmitCardSheet>(`${examPath(branchId, examId)}/admit-cards`, headers(token));

const issueAdmitCards = (branchId: string, examId: string, choice: CardChoice, token: string, csrf: string) =>
  apiClient.post<IssuedCards, CardChoice>(`${examPath(branchId, examId)}/admit-cards`, choice, headers(token, csrf));

const waiveDues = (branchId: string, input: WaiveInput, token: string, csrf: string) =>
  apiClient.post<{ id: string }, WaiveInput>(`/exam-dues/branches/${branchId}/waivers`, input, headers(token, csrf));

const withdrawWaiver = (branchId: string, waiverId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<{ id: string }, { reason: string }>(
    `/exam-dues/branches/${branchId}/waivers/${waiverId}/withdraw`,
    { reason },
    headers(token, csrf),
  );

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// A picture as a data URL, or null when there is none or it cannot be read
// (a card prints without it).
const pictureOrNull = async (load: () => Promise<Blob>): Promise<string | null> => {
  try {
    return await dataUrlOf(await load());
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
};

// Opens the print window at once (inside the click, so pop-up blockers allow
// it), numbers the cards, loads the logo and photos, and writes the page.
const printAdmitCards = async (
  branchId: string,
  examId: string,
  choice: CardChoice,
  token: string,
  csrf: string,
): Promise<IssuedCards> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError("Allow pop-ups for this site to print admit cards.", { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write("<p style='font-family: Arial, sans-serif'>Preparing admit cards…</p>");
  try {
    const issued = (await issueAdmitCards(branchId, examId, choice, token, csrf)).data;
    if (issued.printed.length === 0) {
      view.close();
      return issued;
    }
    const [logo, ...photos] = await Promise.all([
      pictureOrNull(() => getOrganizationLogo(token)),
      ...issued.printed.map((student) =>
        student.hasPhoto ? pictureOrNull(() => getStudentPhoto(branchId, student.studentId, token)) : Promise.resolve(null),
      ),
    ]);
    const photoBy = new Map<string, string>();
    issued.printed.forEach((student, index) => {
      const photo = photos[index];
      if (photo) photoBy.set(student.studentId, photo);
    });
    view.document.open();
    view.document.write(admitCardsHtml(issued, logo ?? null, photoBy));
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
    return issued;
  } catch (error) {
    view.close();
    throw error;
  }
};

export { getAdmitCards, printAdmitCards, waiveDues, withdrawWaiver };
export type { CardChoice };
