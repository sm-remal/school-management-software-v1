import { apiClient } from "@/lib/client/api-client";
import type { Choice, ChoiceOptions, SectionChoices } from "../types/student-subject.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/student-subjects/branches/${branchId}`;

type SaveBody = { students: readonly { enrollmentId: string; choices: readonly Choice[] }[] };

const getChoiceOptions = (branchId: string, token: string) =>
  apiClient.get<ChoiceOptions>(`${base(branchId)}/options`, headers(token));
const getSectionChoices = (branchId: string, sectionId: string, token: string) =>
  apiClient.get<SectionChoices>(`${base(branchId)}/sections/${sectionId}`, headers(token));
const saveSectionChoices = (branchId: string, sectionId: string, body: SaveBody, token: string, csrf: string) =>
  apiClient.put<SectionChoices, SaveBody>(`${base(branchId)}/sections/${sectionId}`, body, headers(token, csrf));

export { getChoiceOptions, getSectionChoices, saveSectionChoices };
