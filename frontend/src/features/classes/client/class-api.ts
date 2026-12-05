import { apiClient } from "@/lib/client/api-client";
import type { ClassInput, SchoolClass } from "../types/class.types";
const headers = (token: string, csrf?: string) => ({
	headers: {
		authorization: `Bearer ${token}`,
		...(csrf ? { "x-csrf-token": csrf } : {}),
	},
});
const endpoint = (branchId: string, id?: string) =>
	`/classes/branches/${branchId}${id ? `/${id}` : ""}`;
const listClasses = (branchId: string, token: string) =>
	apiClient.get<readonly SchoolClass[]>(endpoint(branchId), headers(token));
const createClass = (
	branchId: string,
	input: ClassInput,
	token: string,
	csrf: string,
) =>
	apiClient.post<SchoolClass, ClassInput>(
		endpoint(branchId),
		input,
		headers(token, csrf),
	);
const updateClass = (
	branchId: string,
	id: string,
	input: ClassInput,
	token: string,
	csrf: string,
) =>
	apiClient.patch<SchoolClass, ClassInput>(
		endpoint(branchId, id),
		input,
		headers(token, csrf),
	);
const setClassStatus = (
	branchId: string,
	id: string,
	action: "activate" | "deactivate",
	token: string,
	csrf: string,
) =>
	apiClient.post<SchoolClass, Record<string, never>>(
		`${endpoint(branchId, id)}/${action}`,
		{},
		headers(token, csrf),
	);
export { createClass, listClasses, setClassStatus, updateClass };
