import { describe, expect, it } from "vitest";

import {
  incomeExpenseMoneyUnitLabel,
  incomeExpenseMoneyValue,
  parseIncomeExpenseMoneyUnit,
} from "@/lib/expenses/reporting";

describe("income and expense reporting units", () => {
  it("defaults to million baht", () => {
    expect(parseIncomeExpenseMoneyUnit(null)).toBe("million");
    expect(parseIncomeExpenseMoneyUnit("invalid")).toBe("million");
    expect(incomeExpenseMoneyUnitLabel("million")).toBe("ล้านบาท");
  });

  it("supports baht without changing the source value", () => {
    expect(parseIncomeExpenseMoneyUnit("baht")).toBe("baht");
    expect(incomeExpenseMoneyUnitLabel("baht")).toBe("บาท");
    expect(incomeExpenseMoneyValue("1234567.89", "million")).toBe(1.23456789);
    expect(incomeExpenseMoneyValue("1234567.89", "baht")).toBe(1_234_567.89);
    expect(incomeExpenseMoneyValue(null, "baht")).toBeNull();
  });
});
