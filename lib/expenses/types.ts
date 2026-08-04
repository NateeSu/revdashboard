import type { ValidationIssue } from "@/lib/excel/types";

export type ExpenseDepartment = "อป.1" | "อป.2";
export type ExpenseBucketKind = "department_direct" | "section";

export type ParsedExpenseRow = {
  sourceDepartment: ExpenseDepartment;
  sourceSheetName: string;
  sourceRowNumber: number;
  sourceColumnNumber: number;
  recordKey: string;
  periodMonth: string;
  costCenter: string;
  sectionName: string | null;
  bucketKind: ExpenseBucketKind;
  accountCategoryCode: string;
  accountCategoryName: string;
  componentName: string;
  expenseAmount: string | null;
  sourceIsBlank: boolean;
};

export type ExpenseMonthlyTotal = {
  period: string;
  expense: string;
  op1Expense: string;
  op2Expense: string;
};

export type ExpenseFileSummary = {
  valid: boolean;
  filename: string;
  fileHash: string;
  department: ExpenseDepartment;
  reportYear: number;
  reportEndMonth: string;
  sheetNames: string[];
  monthlySheetNames: string[];
  costCenters: Array<{ code: string; name: string }>;
  categoryCount: number;
  generatedExpenseRowCount: number;
  blankExpenseCellCount: number;
  negativeExpenseCellCount: number;
  negativeExpenseAmount: string;
  currentMonthExpense: string;
  ytdExpense: string;
  issues: ValidationIssue[];
};

export type ExpensePairResult = {
  pairHash: string;
  reportYear: number;
  reportEndMonth: string;
  valid: boolean;
  files: Record<ExpenseDepartment, ExpenseFileSummary>;
  rows: ParsedExpenseRow[];
  monthlyTotals: ExpenseMonthlyTotal[];
  categories: Array<{ code: string; name: string }>;
  generatedExpenseRowCount: number;
  blankExpenseCellCount: number;
  negativeExpenseCellCount: number;
  negativeExpenseAmount: string;
  currentMonthExpense: string;
  ytdExpense: string;
  issues: ValidationIssue[];
};

export type ExpenseWorkbookInput = {
  filename: string;
  data: ArrayBuffer;
};

export class ExpenseParseError extends Error {
  constructor(
    message: string,
    readonly issues: ValidationIssue[]
  ) {
    super(message);
    this.name = "ExpenseParseError";
  }
}
