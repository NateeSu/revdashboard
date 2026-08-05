import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => ({ rpc: vi.fn(), abortSignal: vi.fn() }));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ rpc: supabaseMocks.rpc }),
}));

import { endMonthNumber, fetchIncomeExpenseReport } from "@/lib/query/income-expense";

describe("income-expense query", () => {
  beforeEach(() => {
    supabaseMocks.rpc.mockReset();
    supabaseMocks.abortSignal.mockReset();
    supabaseMocks.rpc.mockReturnValue({ abortSignal: supabaseMocks.abortSignal });
  });

  it("passes the common comparison month and category filter to the RPC", async () => {
    supabaseMocks.abortSignal.mockResolvedValue({
      error: null,
      data: {
        mode: "combined",
        reportYear: 2026,
        throughMonth: 6,
        periods: {
          revenueEndMonth: "2026-07-01",
          expenseEndMonth: "2026-06-01",
          commonEndMonth: "2026-06-01",
          selectedEndMonth: "2026-06-01",
          hasMismatch: true,
        },
        organization: { groupCode: "อป.", groupName: "ภาคตะวันออก", label: "อป. — ภาคตะวันออก" },
        selectedExpenseCategories: ["1"],
        expenseBasis: "before_allocation",
        excludeMspLaborExpense: true,
        categories: [{ code: "1", label: "ค่าใช้จ่ายบุคลากร" }],
        monthly: [
          {
            periodMonth: "2026-06-01",
            revenueBaht: "100.00",
            expenseBaht: "60.00",
            netBaht: "40.00",
          },
        ],
        rows: [
          {
            key: "group:op",
            parentKey: null,
            level: "group",
            unitName: null,
            sectionName: null,
            costCenter: null,
            label: "อป.",
            sortOrder: 100,
            revenueBaht: "100.00",
            expenseBaht: "60.00",
            netBaht: "40.00",
            expenseToRevenuePercent: "60.00",
            ebitdaBaht: "55.00",
            ebitdaMarginPercent: "55.00",
          },
        ],
        totals: {
          revenueBaht: "100.00",
          expenseBaht: "60.00",
          netBaht: "40.00",
          expenseToRevenuePercent: "60.00",
          ebitdaBaht: "55.00",
          ebitdaMarginPercent: "55.00",
        },
      },
    });

    const result = await fetchIncomeExpenseReport(2026, 6, ["1"], "combined");

    expect(supabaseMocks.rpc).toHaveBeenCalledWith("get_income_expense_report_with_filters", {
      p_year: 2026,
      p_through_month: 6,
      p_expense_categories: ["1"],
      p_mode: "combined",
      p_exclude_msp: true,
    });
    expect(result.periods.hasMismatch).toBe(true);
    expect(result.totals.netBaht).toBe("40.00");
  });

  it("forwards the choice to include MSP labor expense", async () => {
    supabaseMocks.abortSignal.mockResolvedValue({
      error: { message: "stop after checking RPC arguments" },
      data: null,
    });

    await expect(fetchIncomeExpenseReport(2026, 6, [], "expense", false)).rejects.toThrow(
      "stop after checking RPC arguments"
    );

    expect(supabaseMocks.rpc).toHaveBeenCalledWith("get_income_expense_report_with_filters", {
      p_year: 2026,
      p_through_month: 6,
      p_expense_categories: [],
      p_mode: "expense",
      p_exclude_msp: false,
    });
  });

  it("extracts a valid month and rejects invalid values", () => {
    expect(endMonthNumber("2026-06-01")).toBe(6);
    expect(endMonthNumber("2026-13-01")).toBeNull();
    expect(endMonthNumber(null)).toBeNull();
  });
});
