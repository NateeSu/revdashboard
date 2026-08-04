import Decimal from "decimal.js";
import type { WorkBook, WorkSheet } from "xlsx";

import { decimalToMoney, getCell, parseMoneyCell, readTextCell } from "@/lib/excel/cells";
import { sha256Hex } from "@/lib/excel/hash";
import { isTotalLabel, normalizeText } from "@/lib/excel/normalization";
import { hasBlockingIssues, moneyMatches, validationIssue } from "@/lib/excel/validator";
import type { ValidationIssue } from "@/lib/excel/types";
import type {
  ExpenseDepartment,
  ExpenseFileSummary,
  ExpensePairResult,
  ExpenseWorkbookInput,
  ParsedExpenseRow,
} from "@/lib/expenses/types";
import { ExpenseParseError } from "@/lib/expenses/types";

const THAI_MONTHS = new Map<string, number>([
  ["มกราคม", 1],
  ["กุมภาพันธ์", 2],
  ["มีนาคม", 3],
  ["เมษายน", 4],
  ["พฤษภาคม", 5],
  ["มิถุนายน", 6],
  ["กรกฎาคม", 7],
  ["สิงหาคม", 8],
  ["กันยายน", 9],
  ["ตุลาคม", 10],
  ["พฤศจิกายน", 11],
  ["ธันวาคม", 12],
]);

const EXPECTED_COST_CENTERS: Record<ExpenseDepartment, Record<string, string>> = {
  "อป.1": {
    "2R30100": "ฝ่ายขายและปฏิบัติการลูกค้า ภาคตะวันออกตอนบน",
    "2R30101": "ส่วนสนับสนุนและบริการฝ่าย",
    "2R30102": "ส่วนขายและบริการลูกค้า ปราจีนบุรี",
    "2R30103": "ส่วนขายและบริการลูกค้า นครนายก",
    "2R30104": "ส่วนขายและบริการลูกค้า สระแก้ว",
    "2R30106": "ส่วนขายและบริการลูกค้า จันทบุรี",
    "2R30107": "ส่วนขายและบริการลูกค้า ตราด",
  },
  "อป.2": {
    "2R30200": "ฝ่ายขายและปฏิบัติการลูกค้า ภาคตะวันออกตอนล่าง",
    "2R30201": "ส่วนสนับสนุนและบริการฝ่าย",
    "2R30202": "ส่วนขายและบริการลูกค้า ชลบุรี",
    "2R30203": "ส่วนขายและบริการลูกค้า ระยอง",
    "2R30204": "ส่วนขายและบริการลูกค้า มาบตาพุด",
    "2R30205": "ส่วนขายและบริการลูกค้า แหลมฉบัง",
    "2R30206": "ส่วนขายและบริการลูกค้า เมืองพัทยา",
    "2R30207": "ส่วนขายและบริการลูกค้า ฉะเชิงเทรา",
  },
};

type SheetRange = { s: { r: number; c: number }; e: { r: number; c: number } };
type CategoryBlock = { code: string; name: string; rows: number[] };
type ParsedSheet = {
  sheetName: string;
  month: number;
  reportYear: number;
  department: ExpenseDepartment;
  costCenters: Array<{ code: string; name: string; columnIndex: number }>;
  rows: ParsedExpenseRow[];
  categoryTotals: Map<string, Decimal>;
  costCenterTotals: Map<string, Decimal>;
  grandTotal: Decimal;
  blankCount: number;
  negativeCount: number;
  negativeAmount: Decimal;
  issues: ValidationIssue[];
};

function blocking(code: string, message: string): never {
  throw new ExpenseParseError(message, [{ code, severity: "error", message }]);
}

function decodeRange(sheet: WorkSheet, decode: (range: string) => SheetRange): SheetRange {
  if (!sheet["!ref"]) blocking("EXPENSE_WORKSHEET_EMPTY", "พบชีทค่าใช้จ่ายที่ไม่มีข้อมูล");
  return decode(sheet["!ref"] as string);
}

function findHeaderRow(sheet: WorkSheet, range: SheetRange): number {
  const end = Math.min(range.e.r, range.s.r + 20);
  for (let row = range.s.r; row <= end; row += 1) {
    if (
      readTextCell(getCell(sheet, row, 0)) === "รหัสหมวดบัญชี" &&
      readTextCell(getCell(sheet, row, 3)) === "รวมทั้งสิ้น"
    ) {
      return row;
    }
  }
  blocking("EXPENSE_HEADER_MISSING", `ไม่พบหัวตารางค่าใช้จ่ายในชีท ${sheet["!ref"] ?? ""}`);
}

function findGrandTotalRow(sheet: WorkSheet, range: SheetRange, startRow: number): number {
  for (let row = startRow; row <= range.e.r; row += 1) {
    if (readTextCell(getCell(sheet, row, 0)) === "รวมทั้งสิ้น") return row;
  }
  blocking("EXPENSE_GRAND_TOTAL_MISSING", "ไม่พบแถวรวมทั้งสิ้นในชีทรายจ่าย");
}

function readPeriod(sheet: WorkSheet, range: SheetRange): { year: number; month: number } | null {
  const end = Math.min(range.e.r, range.s.r + 8);
  for (let row = range.s.r; row <= end; row += 1) {
    const text = readTextCell(getCell(sheet, row, 0));
    const year = text.match(/(25\d{2})/)?.[1];
    const month = [...THAI_MONTHS.entries()].find(([name]) => text.includes(name))?.[1];
    if (text.includes("ประจำเดือน") && year && month) {
      return { year: Number(year) - 543, month };
    }
  }
  return null;
}

function detectDepartment(codes: readonly string[]): ExpenseDepartment {
  if (codes.length && codes.every((code) => code.startsWith("2R301"))) return "อป.1";
  if (codes.length && codes.every((code) => code.startsWith("2R302"))) return "อป.2";
  blocking("EXPENSE_DEPARTMENT_UNKNOWN", "ไม่สามารถระบุฝ่าย อป.1 หรือ อป.2 จากรหัสศูนย์ต้นทุน");
}

function readCostCenters(
  sheet: WorkSheet,
  headerRow: number,
  range: SheetRange
): {
  department: ExpenseDepartment;
  values: Array<{ code: string; name: string; columnIndex: number }>;
} {
  const values: Array<{ code: string; name: string; columnIndex: number }> = [];
  for (let column = 4; column <= range.e.c; column += 1) {
    const code = readTextCell(getCell(sheet, headerRow, column), true);
    if (!code) break;
    values.push({
      code,
      name: readTextCell(getCell(sheet, headerRow + 1, column)),
      columnIndex: column,
    });
  }
  const department = detectDepartment(values.map((item) => item.code));
  return { department, values };
}

function readBlocks(sheet: WorkSheet, startRow: number, grandRow: number): CategoryBlock[] {
  const blocks: CategoryBlock[] = [];
  let current: CategoryBlock | null = null;
  for (let row = startRow; row < grandRow; row += 1) {
    const code = readTextCell(getCell(sheet, row, 0), true);
    const name = readTextCell(getCell(sheet, row, 1));
    const component = readTextCell(getCell(sheet, row, 2));
    if (/^\d+$/.test(code)) {
      if (current) blocks.push(current);
      current = { code, name, rows: [row] };
    } else if (current && (name || component)) {
      current.rows.push(row);
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

function sumCells(sheet: WorkSheet, row: number, columns: readonly number[]): Decimal {
  return columns.reduce(
    (sum, column) => sum.plus(parseMoneyCell(getCell(sheet, row, column)).value ?? 0),
    new Decimal(0)
  );
}

async function parseMonthlySheet(
  sheet: WorkSheet,
  sheetName: string,
  range: SheetRange,
  period: { year: number; month: number }
): Promise<ParsedSheet> {
  const issues: ValidationIssue[] = [];
  const headerRow = findHeaderRow(sheet, range);
  const grandRow = findGrandTotalRow(sheet, range, headerRow + 1);
  const { department, values: costCenters } = readCostCenters(sheet, headerRow, range);
  const expected = EXPECTED_COST_CENTERS[department];
  const actualCodes = costCenters.map((item) => item.code);
  if (
    actualCodes.length !== Object.keys(expected).length ||
    actualCodes.some((code) => !expected[code])
  ) {
    issues.push(
      validationIssue({
        code: "EXPENSE_COST_CENTER_SET_MISMATCH",
        severity: "error",
        message: `${sheetName}: ชุดรหัสศูนย์ต้นทุนไม่ตรงกับโครงสร้าง ${department}`,
      })
    );
  }
  for (const item of costCenters) {
    if (expected[item.code] && normalizeText(expected[item.code]) !== normalizeText(item.name)) {
      issues.push(
        validationIssue({
          code: "EXPENSE_COST_CENTER_NAME_MISMATCH",
          severity: "error",
          message: `${sheetName}: ชื่อศูนย์ต้นทุน ${item.code} ไม่ตรงกับโครงสร้างองค์กร`,
        })
      );
    }
  }

  const blocks = readBlocks(sheet, headerRow + 2, grandRow);
  const rows: ParsedExpenseRow[] = [];
  const categoryTotals = new Map<string, Decimal>();
  const costCenterTotals = new Map(costCenters.map((item) => [item.code, new Decimal(0)]));
  let blankCount = 0;
  let negativeCount = 0;
  let negativeAmount = new Decimal(0);

  for (const block of blocks) {
    const totalRow = block.rows.find((row) => isTotalLabel(readTextCell(getCell(sheet, row, 1))));
    const factRows = block.rows.filter((row) => row !== totalRow);
    const factCategoryTotal = factRows.reduce(
      (sum, row) => sum.plus(parseMoneyCell(getCell(sheet, row, 3)).value ?? 0),
      new Decimal(0)
    );
    categoryTotals.set(block.code, factCategoryTotal);

    for (const row of factRows) {
      const sourceTotal = parseMoneyCell(getCell(sheet, row, 3)).value ?? new Decimal(0);
      const calculatedTotal = sumCells(
        sheet,
        row,
        costCenters.map((item) => item.columnIndex)
      );
      if (!moneyMatches(sourceTotal, calculatedTotal)) {
        issues.push(
          validationIssue({
            code: "EXPENSE_ROW_TOTAL_MISMATCH",
            severity: "error",
            sourceRow: row + 1,
            message: `${sheetName}: ยอดรวมแถวไม่ตรงกับผลรวมศูนย์ต้นทุน`,
            expected: decimalToMoney(calculatedTotal),
            actual: decimalToMoney(sourceTotal),
          })
        );
      }

      const componentName =
        readTextCell(getCell(sheet, row, 2)) || readTextCell(getCell(sheet, row, 1)) || block.name;
      const componentIndex = factRows.indexOf(row) + 1;
      for (const center of costCenters) {
        const parsed = parseMoneyCell(getCell(sheet, row, center.columnIndex));
        if (parsed.sourceIsBlank) blankCount += 1;
        if (parsed.value?.isNegative()) {
          negativeCount += 1;
          negativeAmount = negativeAmount.plus(parsed.value);
        }
        const canonicalKey = JSON.stringify([
          period.year,
          period.month,
          department,
          center.code,
          block.code,
          componentName,
          componentIndex,
        ]);
        rows.push({
          sourceDepartment: department,
          sourceSheetName: sheetName,
          sourceRowNumber: row + 1,
          sourceColumnNumber: center.columnIndex + 1,
          recordKey: await sha256Hex(canonicalKey),
          periodMonth: `${period.year}-${String(period.month).padStart(2, "0")}-01`,
          costCenter: center.code,
          sectionName: center.code.endsWith("00") ? null : center.name,
          bucketKind: center.code.endsWith("00") ? "department_direct" : "section",
          accountCategoryCode: block.code,
          accountCategoryName: block.name,
          componentName,
          expenseAmount: parsed.value === null ? null : decimalToMoney(parsed.value),
          sourceIsBlank: parsed.sourceIsBlank,
        });
        costCenterTotals.set(
          center.code,
          (costCenterTotals.get(center.code) ?? new Decimal(0)).plus(parsed.value ?? 0)
        );
      }
    }

    if (totalRow !== undefined) {
      const control = parseMoneyCell(getCell(sheet, totalRow, 3)).value ?? new Decimal(0);
      if (!moneyMatches(control, factCategoryTotal)) {
        issues.push(
          validationIssue({
            code: "EXPENSE_CATEGORY_TOTAL_MISMATCH",
            severity: "error",
            sourceRow: totalRow + 1,
            message: `${sheetName}: ยอด Total ของหมวด ${block.code} ไม่ตรงกับรายการย่อย`,
          })
        );
      }
      for (const center of costCenters) {
        const controlCell = parseMoneyCell(getCell(sheet, totalRow, center.columnIndex)).value ?? 0;
        const detailValue = factRows.reduce(
          (sum, row) =>
            sum.plus(parseMoneyCell(getCell(sheet, row, center.columnIndex)).value ?? 0),
          new Decimal(0)
        );
        if (!moneyMatches(new Decimal(controlCell), detailValue)) {
          issues.push(
            validationIssue({
              code: "EXPENSE_CATEGORY_CENTER_TOTAL_MISMATCH",
              severity: "error",
              sourceRow: totalRow + 1,
              message: `${sheetName}: Total หมวด ${block.code} ของ ${center.code} ไม่ตรงกับรายการย่อย`,
            })
          );
        }
      }
    }
  }

  const grandTotal = parseMoneyCell(getCell(sheet, grandRow, 3)).value ?? new Decimal(0);
  const calculatedGrand = [...categoryTotals.values()].reduce(
    (sum, value) => sum.plus(value),
    new Decimal(0)
  );
  if (!moneyMatches(grandTotal, calculatedGrand)) {
    issues.push(
      validationIssue({
        code: "EXPENSE_GRAND_TOTAL_MISMATCH",
        severity: "error",
        sourceRow: grandRow + 1,
        message: `${sheetName}: ยอดรวมทั้งสิ้นไม่ตรงกับผลรวมหมวดค่าใช้จ่าย`,
      })
    );
  }
  for (const center of costCenters) {
    const control = parseMoneyCell(getCell(sheet, grandRow, center.columnIndex)).value ?? 0;
    if (!moneyMatches(new Decimal(control), costCenterTotals.get(center.code) ?? new Decimal(0))) {
      issues.push(
        validationIssue({
          code: "EXPENSE_GRAND_CENTER_TOTAL_MISMATCH",
          severity: "error",
          sourceRow: grandRow + 1,
          message: `${sheetName}: ยอดรวมทั้งสิ้นของ ${center.code} ไม่ตรงกับผลรวมรายการ`,
        })
      );
    }
  }

  return {
    sheetName,
    month: period.month,
    reportYear: period.year,
    department,
    costCenters,
    rows,
    categoryTotals,
    costCenterTotals,
    grandTotal,
    blankCount,
    negativeCount,
    negativeAmount,
    issues,
  };
}

function compareControl(
  issues: ValidationIssue[],
  code: string,
  message: string,
  actual: Decimal,
  expected: Decimal
) {
  if (!moneyMatches(actual, expected)) {
    issues.push(
      validationIssue({
        code,
        severity: "error",
        message,
        actual: decimalToMoney(actual),
        expected: decimalToMoney(expected),
      })
    );
  }
}

async function parseExpenseFile(input: ExpenseWorkbookInput): Promise<{
  summary: ExpenseFileSummary;
  rows: ParsedExpenseRow[];
  monthlyTotals: Map<number, Decimal>;
  categories: Map<string, string>;
}> {
  const XLSX = await import("xlsx");
  let workbook: WorkBook;
  try {
    workbook = XLSX.read(input.data, {
      type: "array",
      cellFormula: true,
      cellNF: true,
      cellText: true,
    });
  } catch {
    blocking("EXPENSE_WORKBOOK_PARSE_FAILED", `ไม่สามารถอ่านไฟล์ ${input.filename}`);
  }

  const parsedSheets: ParsedSheet[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const range = decodeRange(sheet, XLSX.utils.decode_range);
    const period = readPeriod(sheet, range);
    if (period) parsedSheets.push(await parseMonthlySheet(sheet, sheetName, range, period));
  }
  if (!parsedSheets.length) {
    blocking("EXPENSE_MONTHLY_SHEETS_MISSING", `ไม่พบชีทรายเดือนระดับส่วนงานใน ${input.filename}`);
  }

  parsedSheets.sort((a, b) => a.month - b.month);
  const department = parsedSheets[0].department;
  const reportYear = parsedSheets[0].reportYear;
  const issues = parsedSheets.flatMap((sheet) => sheet.issues);
  if (parsedSheets.some((sheet) => sheet.department !== department)) {
    issues.push(
      validationIssue({
        code: "EXPENSE_DEPARTMENT_MIXED",
        severity: "error",
        message: `${input.filename}: พบข้อมูลมากกว่าหนึ่งฝ่าย`,
      })
    );
  }
  if (parsedSheets.some((sheet) => sheet.reportYear !== reportYear)) {
    issues.push(
      validationIssue({
        code: "EXPENSE_YEAR_MIXED",
        severity: "error",
        message: `${input.filename}: ชีทรายเดือนอยู่คนละปี`,
      })
    );
  }
  if (parsedSheets.some((sheet, index) => sheet.month !== index + 1)) {
    issues.push(
      validationIssue({
        code: "EXPENSE_MONTHS_NOT_CONTINUOUS",
        severity: "error",
        message: `${input.filename}: เดือนต้องเรียงต่อเนื่องตั้งแต่มกราคม`,
      })
    );
  }

  const latest = parsedSheets.at(-1) as ParsedSheet;
  const reportEndMonth = `${reportYear}${String(latest.month).padStart(2, "0")}`;
  if (!input.filename.includes(reportEndMonth)) {
    issues.push(
      validationIssue({
        code: "EXPENSE_FILENAME_PERIOD_MISMATCH",
        severity: "warning",
        message: `${input.filename}: ชื่อไฟล์ไม่ตรงกับงวดล่าสุด ${reportEndMonth}`,
      })
    );
  }

  const costCenterSignature = (sheet: ParsedSheet) =>
    sheet.costCenters.map((item) => `${item.code}|${normalizeText(item.name)}`).join("||");
  if (new Set(parsedSheets.map(costCenterSignature)).size !== 1) {
    issues.push(
      validationIssue({
        code: "EXPENSE_COST_CENTERS_CHANGED",
        severity: "error",
        message: `${input.filename}: ศูนย์ต้นทุนเปลี่ยนแปลงระหว่างเดือน`,
      })
    );
  }

  const monthlyTotals = new Map(parsedSheets.map((sheet) => [sheet.month, sheet.grandTotal]));
  const ytdExpense = parsedSheets.reduce(
    (sum, sheet) => sum.plus(sheet.grandTotal),
    new Decimal(0)
  );
  const cumulativeSheetName = workbook.SheetNames.find((name) =>
    name.startsWith("สะสมระดับส่วนงาน-")
  );
  if (!cumulativeSheetName) {
    issues.push(
      validationIssue({
        code: "EXPENSE_CUMULATIVE_SHEET_MISSING",
        severity: "error",
        message: `${input.filename}: ไม่พบชีทสะสมระดับส่วนงาน`,
      })
    );
  } else {
    const sheet = workbook.Sheets[cumulativeSheetName];
    const range = decodeRange(sheet, XLSX.utils.decode_range);
    const headerRow = findHeaderRow(sheet, range);
    const grandRow = findGrandTotalRow(sheet, range, headerRow + 1);
    const control = parseMoneyCell(getCell(sheet, grandRow, 3)).value ?? new Decimal(0);
    compareControl(
      issues,
      "EXPENSE_CUMULATIVE_TOTAL_MISMATCH",
      `${input.filename}: ยอดชีทสะสมไม่ตรงกับผลรวมชีทรายเดือน`,
      control,
      ytdExpense
    );
  }

  const summarySheetName = workbook.SheetNames.find((name) => name.startsWith("รายเดือน-"));
  if (!summarySheetName) {
    issues.push(
      validationIssue({
        code: "EXPENSE_MONTHLY_SUMMARY_SHEET_MISSING",
        severity: "error",
        message: `${input.filename}: ไม่พบชีทสรุปรายเดือน`,
      })
    );
  } else {
    const sheet = workbook.Sheets[summarySheetName];
    const range = decodeRange(sheet, XLSX.utils.decode_range);
    const headerRow = findHeaderRow(sheet, range);
    const grandRow = findGrandTotalRow(sheet, range, headerRow + 1);
    for (let column = 4; column <= range.e.c; column += 1) {
      const label = readTextCell(getCell(sheet, headerRow, column));
      const month = THAI_MONTHS.get(label);
      if (!month) continue;
      const control = parseMoneyCell(getCell(sheet, grandRow, column)).value ?? new Decimal(0);
      compareControl(
        issues,
        "EXPENSE_MONTHLY_SUMMARY_MISMATCH",
        `${input.filename}: ยอดสรุปเดือน${label}ไม่ตรงกับชีทรายเดือน`,
        control,
        monthlyTotals.get(month) ?? new Decimal(0)
      );
    }
  }

  const rows = parsedSheets.flatMap((sheet) => sheet.rows);
  const categories = new Map<string, string>();
  for (const row of rows) categories.set(row.accountCategoryCode, row.accountCategoryName);
  const unionCodes = [...categories.keys()];
  for (const sheet of parsedSheets) {
    const missing = unionCodes.filter((code) => !sheet.categoryTotals.has(code));
    if (missing.length) {
      issues.push(
        validationIssue({
          code: "EXPENSE_CATEGORIES_ABSENT",
          severity: "info",
          message: `${sheet.sheetName}: ไม่มีรายการหมวด ${missing.join(", ")} ในเดือนนี้`,
        })
      );
    }
  }

  const blankExpenseCellCount = parsedSheets.reduce((sum, sheet) => sum + sheet.blankCount, 0);
  const negativeExpenseCellCount = parsedSheets.reduce(
    (sum, sheet) => sum + sheet.negativeCount,
    0
  );
  const negativeExpenseAmount = parsedSheets.reduce(
    (sum, sheet) => sum.plus(sheet.negativeAmount),
    new Decimal(0)
  );
  if (negativeExpenseCellCount) {
    issues.push(
      validationIssue({
        code: "NEGATIVE_EXPENSE",
        severity: "warning",
        message: `${input.filename}: พบค่ารายจ่ายติดลบ ${negativeExpenseCellCount.toLocaleString("th-TH")} ช่อง`,
      })
    );
  }

  const fileHash = await sha256Hex(input.data);
  const summary: ExpenseFileSummary = {
    valid: !hasBlockingIssues(issues),
    filename: input.filename,
    fileHash,
    department,
    reportYear,
    reportEndMonth,
    sheetNames: workbook.SheetNames,
    monthlySheetNames: parsedSheets.map((sheet) => sheet.sheetName),
    costCenters: latest.costCenters.map(({ code, name }) => ({ code, name })),
    categoryCount: categories.size,
    generatedExpenseRowCount: rows.length,
    blankExpenseCellCount,
    negativeExpenseCellCount,
    negativeExpenseAmount: decimalToMoney(negativeExpenseAmount),
    currentMonthExpense: decimalToMoney(latest.grandTotal),
    ytdExpense: decimalToMoney(ytdExpense),
    issues,
  };
  return { summary, rows, monthlyTotals, categories };
}

export async function parseExpensePair(
  inputs: readonly ExpenseWorkbookInput[]
): Promise<ExpensePairResult> {
  if (inputs.length !== 2)
    blocking("EXPENSE_PAIR_REQUIRED", "กรุณาเลือกไฟล์รายจ่าย อป.1 และ อป.2 รวม 2 ไฟล์");
  const parsed = await Promise.all(inputs.map(parseExpenseFile));
  const byDepartment = new Map(parsed.map((item) => [item.summary.department, item]));
  if (!byDepartment.has("อป.1") || !byDepartment.has("อป.2") || byDepartment.size !== 2) {
    blocking("EXPENSE_PAIR_DEPARTMENT_MISMATCH", "ต้องมีไฟล์ อป.1 และ อป.2 อย่างละหนึ่งไฟล์");
  }
  const op1 = byDepartment.get("อป.1") as Awaited<ReturnType<typeof parseExpenseFile>>;
  const op2 = byDepartment.get("อป.2") as Awaited<ReturnType<typeof parseExpenseFile>>;
  const issues = [...op1.summary.issues, ...op2.summary.issues];
  if (
    op1.summary.reportYear !== op2.summary.reportYear ||
    op1.summary.reportEndMonth !== op2.summary.reportEndMonth
  ) {
    issues.push(
      validationIssue({
        code: "EXPENSE_PAIR_PERIOD_MISMATCH",
        severity: "error",
        message: "ไฟล์ อป.1 และ อป.2 ต้องเป็นปีและงวดล่าสุดเดียวกัน",
      })
    );
  }

  const reportYear = op1.summary.reportYear;
  const reportEndMonth = op1.summary.reportEndMonth;
  const endMonth = Number(reportEndMonth.slice(4, 6));
  const monthlyTotals = Array.from({ length: endMonth }, (_, index) => {
    const month = index + 1;
    const op1Expense = op1.monthlyTotals.get(month) ?? new Decimal(0);
    const op2Expense = op2.monthlyTotals.get(month) ?? new Decimal(0);
    return {
      period: `${reportYear}${String(month).padStart(2, "0")}`,
      expense: decimalToMoney(op1Expense.plus(op2Expense)),
      op1Expense: decimalToMoney(op1Expense),
      op2Expense: decimalToMoney(op2Expense),
    };
  });
  const categories = new Map([...op1.categories, ...op2.categories]);
  const rows = [...op1.rows, ...op2.rows];
  const negativeExpenseAmount = new Decimal(op1.summary.negativeExpenseAmount).plus(
    op2.summary.negativeExpenseAmount
  );
  const pairHash = await sha256Hex([op1.summary.fileHash, op2.summary.fileHash].sort().join(":"));

  return {
    pairHash,
    reportYear,
    reportEndMonth,
    valid: !hasBlockingIssues(issues),
    files: { "อป.1": op1.summary, "อป.2": op2.summary },
    rows,
    monthlyTotals,
    categories: [...categories.entries()]
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => Number(a.code) - Number(b.code)),
    generatedExpenseRowCount: rows.length,
    blankExpenseCellCount: op1.summary.blankExpenseCellCount + op2.summary.blankExpenseCellCount,
    negativeExpenseCellCount:
      op1.summary.negativeExpenseCellCount + op2.summary.negativeExpenseCellCount,
    negativeExpenseAmount: decimalToMoney(negativeExpenseAmount),
    currentMonthExpense: monthlyTotals.at(-1)?.expense ?? "0.00",
    ytdExpense: decimalToMoney(
      monthlyTotals.reduce((sum, item) => sum.plus(item.expense), new Decimal(0))
    ),
    issues,
  };
}
