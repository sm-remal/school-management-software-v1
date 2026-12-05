import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { FeeList } from "../types/fee.types";

const list: FeeList = {
  date: "2026-11-25",
  heads: [
    {
      id: "t",
      code: "TUITION",
      name: "Tuition fee",
      description: null,
      frequency: "MONTHLY",
      displayOrder: 0,
      status: "ACTIVE",
      rateCount: 0,
      usedCount: 0,
    },
  ],
  classes: [{ classKey: "class 5", className: "Class 5", branches: ["Mugda Campus"], cells: [null], monthlyTotal: 0 }],
  unmatched: [],
};

const setFeeRates = vi.fn(async () => ({ data: { saved: 1, skipped: 0, list } }));
vi.mock("./fee-api", () => ({
  getFeeList: vi.fn(async (date: string) => ({ data: { ...list, date } })),
  getRateHistory: vi.fn(async () => ({ data: [] })),
  setFeeRates: (...args: unknown[]) => setFeeRates(...(args as [])),
  deleteFeeRate: vi.fn(),
}));

const { FeeListPanel } = await import("./fee-list-panel");

describe("FeeListPanel", () => {
  it("takes a typed amount and saves it from the chosen date", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FeeListPanel accessToken="token" can={() => true} requireCsrf={() => "csrf"} />
      </QueryClientProvider>,
    );
    const box = await screen.findByLabelText("Tuition fee for Class 5");
    await user.type(box, "1500");
    expect(box).toHaveValue("1500");
    const save = screen.getByRole("button", { name: /Save 1 change/ });
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() => expect(setFeeRates).toHaveBeenCalledTimes(1));
    expect(setFeeRates.mock.calls[0]).toEqual([
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      [{ feeCategoryId: "t", className: "Class 5", amount: 1500 }],
      "token",
      "csrf",
    ]);
  });
});
