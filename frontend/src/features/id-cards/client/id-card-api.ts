import { getEmployeePhoto } from "@/features/employees/client/employee-api";
import { getOrganizationLogo } from "@/features/organization/client/organization-api";
import { getStudentPhoto } from "@/features/students/client/student-api";
import { apiClient } from "@/lib/client/api-client";
import { qrSvg, verifyLink } from "@/features/verification/types/verify-link";
import { ApiError } from "@/lib/shared/api-error";
import {
  type CardHolder,
  type CardSummary,
  type EmployeeCardRow,
  idCardsHtml,
  type PrintedCard,
  type StudentCardList,
} from "../types/id-card.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/id-cards/branches/${branchId}`;
const holderPath = (holder: CardHolder) => (holder === "STUDENT" ? "students" : "employees");

type StudentFilter = Readonly<{ academicYearId: string; classId: string; sectionId: string | null }>;

const listStudentCards = (branchId: string, filter: StudentFilter, token: string) => {
  const query = new URLSearchParams({ academicYearId: filter.academicYearId, classId: filter.classId });
  if (filter.sectionId) query.set("sectionId", filter.sectionId);
  return apiClient.get<StudentCardList>(`${base(branchId)}/students?${query.toString()}`, headers(token));
};

const listEmployeeCards = (branchId: string, token: string) =>
  apiClient.get<readonly EmployeeCardRow[]>(`${base(branchId)}/employees`, headers(token));

const replaceCard = (branchId: string, holder: CardHolder, cardId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<CardSummary, { reason: string }>(
    `${base(branchId)}/${holderPath(holder)}/cards/${cardId}/replace`,
    { reason },
    headers(token, csrf),
  );

type PrintChoice =
  | Readonly<{ holder: "STUDENT"; academicYearId: string; ids: readonly string[] }>
  | Readonly<{ holder: "EMPLOYEE"; ids: readonly string[] }>;

const requestPrint = (branchId: string, choice: PrintChoice, token: string, csrf: string) =>
  choice.holder === "STUDENT"
    ? apiClient.post<readonly PrintedCard[], { academicYearId: string; studentIds: readonly string[] }>(
        `${base(branchId)}/students/print`,
        { academicYearId: choice.academicYearId, studentIds: choice.ids },
        headers(token, csrf),
      )
    : apiClient.post<readonly PrintedCard[], { employeeIds: readonly string[] }>(
        `${base(branchId)}/employees/print`,
        { employeeIds: choice.ids },
        headers(token, csrf),
      );

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// A picture as a data URL, or null when it cannot be loaded (the card prints
// with an empty photo box).
const pictureOrNull = async (load: () => Promise<Blob>): Promise<string | null> => {
  try {
    return await dataUrlOf(await load());
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
};

// Opens the print window at once (inside the click, so pop-up blockers allow
// it), records the print, loads the logo and photos, and writes the sheets.
const printIdCards = async (
  branchId: string,
  choice: PrintChoice,
  token: string,
  csrf: string,
): Promise<readonly PrintedCard[]> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError("Allow pop-ups for this site to print ID cards.", { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write("<p style='font-family: Arial, sans-serif'>Preparing ID cards…</p>");
  try {
    const cards = (await requestPrint(branchId, choice, token, csrf)).data;
    const photoOf = (card: PrintedCard) =>
      choice.holder === "STUDENT"
        ? getStudentPhoto(branchId, card.holderId, token)
        : getEmployeePhoto(branchId, card.holderId, token);
    const [logo, ...photos] = await Promise.all([
      pictureOrNull(() => getOrganizationLogo(token)),
      ...cards.map((card) => (card.hasPhoto ? pictureOrNull(() => photoOf(card)) : Promise.resolve(null))),
    ]);
    const photoBy = new Map<string, string>();
    cards.forEach((card, index) => {
      const photo = photos[index];
      if (photo) photoBy.set(card.holderId, photo);
    });
    const qrBy = new Map<string, string>();
    for (const card of cards) {
      const { snapshot } = card;
      const id = snapshot.holderType === "STUDENT" ? snapshot.studentNumber : snapshot.employeeNo;
      const qr = await qrSvg(verifyLink({ number: snapshot.cardNo, id }));
      if (qr) qrBy.set(card.id, qr);
    }
    view.document.open();
    view.document.write(idCardsHtml(cards, logo ?? null, photoBy, qrBy));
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
    return cards;
  } catch (error) {
    view.close();
    throw error;
  }
};

export { listEmployeeCards, listStudentCards, printIdCards, replaceCard };
export type { PrintChoice, StudentFilter };
