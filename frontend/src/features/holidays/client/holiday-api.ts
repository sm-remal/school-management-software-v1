import { apiClient } from "@/lib/client/api-client";
import type { Holiday, HolidayCheck, HolidayInput, HolidayYear } from "../types/holiday.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listHolidays = (year: number, token: string) =>
  apiClient.get<HolidayYear>(`/holidays?year=${year}`, headers(token));

const checkHoliday = (date: string, token: string) =>
  apiClient.get<HolidayCheck>(`/holidays/check?date=${encodeURIComponent(date)}&audience=students`, headers(token));

const createHoliday = (input: HolidayInput, token: string, csrf: string) =>
  apiClient.post<Holiday, HolidayInput>("/holidays", input, headers(token, csrf));

const updateHoliday = (holidayId: string, input: HolidayInput, token: string, csrf: string) =>
  apiClient.patch<Holiday, HolidayInput>(`/holidays/${holidayId}`, input, headers(token, csrf));

const setHolidayStatus = (
  holidayId: string,
  action: "activate" | "deactivate",
  token: string,
  csrf: string,
) => apiClient.post<Holiday, Record<string, never>>(`/holidays/${holidayId}/${action}`, {}, headers(token, csrf));

export { checkHoliday, createHoliday, listHolidays, setHolidayStatus, updateHoliday };
