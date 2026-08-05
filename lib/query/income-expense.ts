import { z } from "zod";

import { createClient } from "@/lib/supabase/client";

export const incomeExpenseModeSchema = z.enum(["combined", "expense"]);
export type IncomeExpenseMode = z.infer<typeof incomeExpenseModeSchema>;

export const incomeExpenseAvailableYearSchema = z.object({
  report_year: z.number().int(),
  revenue_batch_id: z.string().uuid().nullable(),
  expense_batch_id: z.string().uuid().nullable(),
  revenue_end_month: z.string().nullable(),
  expense_end_month: z.string().nullable(),
  common_end_month: z.string().nullable(),
  has_revenue: z.boolean(),
  has_expense: z.boolean(),
});

const nullableMoney = z.string().nullable();
const periodSchema = z.string().nullable();

const reportRowSchema = z.object({
  key: z.string(),
  parentKey: z.string().nullable(),
  level: z.enum(["group", "department", "section", "overhead"]),
  unitName: z.string().nullable(),
  sectionName: z.string().nullable(),
  costCenter: z.string().nullable(),
  label: z.string(),
  sortOrder: z.number().int(),
  revenueBaht: nullableMoney,
  expenseBaht: z.string(),
  netBaht: nullableMoney,
  expenseToRevenuePercent: nullableMoney,
  ebitdaBaht: nullableMoney,
  ebitdaMarginPercent: nullableMoney,
});

const metricSchema = z.object({
  revenueBaht: nullableMoney,
  expenseBaht: z.string(),
  netBaht: nullableMoney,
  expenseToRevenuePercent: nullableMoney,
  ebitdaBaht: nullableMoney,
  ebitdaMarginPercent: nullableMoney,
});

export const incomeExpenseReportSchema = z.object({
  mode: incomeExpenseModeSchema,
  reportYear: z.number().int(),
  throughMonth: z.number().int().min(1).max(12),
  periods: z.object({
    revenueEndMonth: periodSchema,
    expenseEndMonth: periodSchema,
    commonEndMonth: periodSchema,
    selectedEndMonth: z.string(),
    hasMismatch: z.boolean(),
  }),
  organization: z.object({
    groupCode: z.string(),
    groupName: z.string(),
    label: z.string(),
  }),
  selectedExpenseCategories: z.array(z.string()),
  expenseBasis: z.literal("before_allocation"),
  excludeMspLaborExpense: z.boolean(),
  categories: z.array(z.object({ code: z.string(), label: z.string() })),
  monthly: z.array(
    z.object({
      periodMonth: z.string(),
      revenueBaht: nullableMoney,
      expenseBaht: z.string(),
      netBaht: nullableMoney,
    })
  ),
  rows: z.array(reportRowSchema),
  totals: metricSchema,
});

export type IncomeExpenseAvailableYear = z.infer<typeof incomeExpenseAvailableYearSchema>;
export type IncomeExpenseReport = z.infer<typeof incomeExpenseReportSchema>;
export type IncomeExpenseReportRow = z.infer<typeof reportRowSchema>;

export async function fetchIncomeExpenseAvailableYears(): Promise<IncomeExpenseAvailableYear[]> {
  const { data, error } = await createClient().rpc("get_income_expense_available_years");
  if (error) throw new Error(error.message);
  return z.array(incomeExpenseAvailableYearSchema).parse(data ?? []);
}

export async function fetchIncomeExpenseReport(
  year: number,
  month: number,
  categories: string[],
  mode: IncomeExpenseMode,
  excludeMsp = true,
  signal?: AbortSignal
): Promise<IncomeExpenseReport> {
  const { data, error } = await createClient()
    .rpc("get_income_expense_report_with_filters", {
      p_year: year,
      p_through_month: month,
      p_expense_categories: categories,
      p_mode: mode,
      p_exclude_msp: excludeMsp,
    })
    .abortSignal(signal ?? new AbortController().signal);

  if (error) throw new Error(error.message);
  return incomeExpenseReportSchema.parse(data);
}

export function endMonthNumber(value: string | null): number | null {
  if (!value) return null;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12 ? month : null;
}
