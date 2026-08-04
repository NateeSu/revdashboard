import { EmptyDashboard } from "@/components/dashboard/dashboard-view";
import { IncomeExpenseReportView } from "@/components/reports/income-expense-report";
import { incomeExpenseAvailableYearSchema } from "@/lib/query/income-expense";
import { createClient } from "@/lib/supabase/server";

export default async function IncomeExpensePage() {
  const { data, error } = await (await createClient()).rpc("get_income_expense_available_years");
  if (error) throw new Error(error.message);
  const years = (data ?? []).map((item) => incomeExpenseAvailableYearSchema.parse(item));
  if (!years.some((item) => item.has_revenue && item.has_expense)) return <EmptyDashboard />;
  return <IncomeExpenseReportView availableYears={years} mode="combined" />;
}
