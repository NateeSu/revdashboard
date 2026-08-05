export type IncomeExpenseMoneyUnit = "million" | "baht";

export const DEFAULT_INCOME_EXPENSE_MONEY_UNIT: IncomeExpenseMoneyUnit = "million";

export function parseIncomeExpenseMoneyUnit(value: string | null): IncomeExpenseMoneyUnit {
  return value === "baht" ? "baht" : DEFAULT_INCOME_EXPENSE_MONEY_UNIT;
}

export function incomeExpenseMoneyUnitLabel(unit: IncomeExpenseMoneyUnit): "ล้านบาท" | "บาท" {
  return unit === "million" ? "ล้านบาท" : "บาท";
}

export function incomeExpenseMoneyValue(
  value: string | null,
  unit: IncomeExpenseMoneyUnit
): number | null {
  if (value === null) return null;
  const number = Number(value);
  return unit === "million" ? number / 1_000_000 : number;
}
