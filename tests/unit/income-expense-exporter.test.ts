import { describe, expect, it } from "vitest";

import { buildIncomeExpenseWorkbook } from "@/lib/excel/income-expense-exporter";
import type { IncomeExpenseReport } from "@/lib/query/income-expense";

const combinedReport: IncomeExpenseReport = {
  mode: "combined",
  reportYear: 2026,
  throughMonth: 2,
  periods: {
    revenueEndMonth: "2026-02-01",
    expenseEndMonth: "2026-02-01",
    commonEndMonth: "2026-02-01",
    selectedEndMonth: "2026-02-01",
    hasMismatch: false,
  },
  organization: {
    groupCode: "อป.",
    groupName: "กลุ่มปฏิบัติการ",
    label: "อป. — กลุ่มปฏิบัติการ",
  },
  selectedExpenseCategories: [],
  expenseBasis: "before_allocation",
  excludeMspLaborExpense: true,
  categories: [{ code: "100", label: "ค่าใช้จ่ายดำเนินงาน" }],
  monthly: [
    {
      periodMonth: "2026-01-01",
      revenueBaht: "100000000.00",
      expenseBaht: "60000000.00",
      netBaht: "40000000.00",
    },
    {
      periodMonth: "2026-02-01",
      revenueBaht: "120000000.00",
      expenseBaht: "70000000.00",
      netBaht: "50000000.00",
    },
  ],
  rows: [
    {
      key: "department:op1",
      parentKey: "group:op",
      level: "department",
      unitName: "อป.1",
      sectionName: null,
      costCenter: "OP1",
      label: "ฝ่าย อป.1",
      sortOrder: 10,
      revenueBaht: "220000000.00",
      expenseBaht: "130000000.00",
      netBaht: "90000000.00",
      expenseToRevenuePercent: "59.09",
      ebitdaBaht: "95000000.00",
      ebitdaMarginPercent: "43.18",
    },
    {
      key: "group:op",
      parentKey: null,
      level: "group",
      unitName: null,
      sectionName: null,
      costCenter: null,
      label: "รวม อป.",
      sortOrder: 20,
      revenueBaht: "220000000.00",
      expenseBaht: "130000000.00",
      netBaht: "90000000.00",
      expenseToRevenuePercent: "59.09",
      ebitdaBaht: "95000000.00",
      ebitdaMarginPercent: "43.18",
    },
  ],
  totals: {
    revenueBaht: "220000000.00",
    expenseBaht: "130000000.00",
    netBaht: "90000000.00",
    expenseToRevenuePercent: "59.09",
    ebitdaBaht: "95000000.00",
    ebitdaMarginPercent: "43.18",
  },
};

function expenseReport(): IncomeExpenseReport {
  return {
    ...combinedReport,
    mode: "expense",
    monthly: combinedReport.monthly.map((row) => ({
      ...row,
      revenueBaht: null,
      netBaht: null,
    })),
    rows: combinedReport.rows.map((row) => ({
      ...row,
      revenueBaht: null,
      netBaht: null,
      expenseToRevenuePercent: null,
      ebitdaBaht: null,
      ebitdaMarginPercent: null,
    })),
    totals: {
      ...combinedReport.totals,
      revenueBaht: null,
      netBaht: null,
      expenseToRevenuePercent: null,
      ebitdaBaht: null,
      ebitdaMarginPercent: null,
    },
  };
}

describe("income and expense Excel export", () => {
  it("exports the combined report in million baht with EBT labels", async () => {
    const workbook = await buildIncomeExpenseWorkbook({
      report: combinedReport,
      moneyUnit: "million",
      exportedAt: new Date("2026-08-05T03:00:00.000Z"),
    });

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "สรุป",
      "รายเดือน",
      "โครงสร้าง อป.",
    ]);
    const summary = workbook.getWorksheet("สรุป");
    expect(summary?.getCell("A1").value).toBe("รายได้-รายจ่าย ภายใต้ อป.");
    expect(summary?.getCell("A9").value).toBe("หน่วยเงิน");
    expect(summary?.getCell("B9").value).toBe("ล้านบาท");
    expect(summary?.getCell("A16").value).toBe("EBT (กำไรก่อนหักภาษีเงินได้)");
    expect(summary?.getCell("B16").value).toBe(90);

    const monthly = workbook.getWorksheet("รายเดือน");
    expect(monthly?.getCell("D1").value).toBe("EBT (กำไรก่อนหักภาษีเงินได้) (ล้านบาท)");
    expect(monthly?.getCell("D2").value).toBe(40);
    expect(workbook.getWorksheet("โครงสร้าง อป.")?.getCell("G1").value).toBe(
      "EBT (กำไรก่อนหักภาษีเงินได้) (ล้านบาท)"
    );

    const buffer = await workbook.xlsx.writeBuffer();
    const ExcelJSModule = await import("exceljs");
    const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
    const reopenedWorkbook = new ExcelJS.Workbook();
    await reopenedWorkbook.xlsx.load(buffer);
    expect(reopenedWorkbook.getWorksheet("รายเดือน")?.getCell("D2").value).toBe(40);
  }, 15_000);

  it("exports the expense report in baht without combined-only columns", async () => {
    const workbook = await buildIncomeExpenseWorkbook({
      report: expenseReport(),
      moneyUnit: "baht",
      exportedAt: new Date("2026-08-05T03:00:00.000Z"),
    });

    const summary = workbook.getWorksheet("สรุป");
    expect(summary?.getCell("A1").value).toBe("ภาพรวมรายจ่าย ภายใต้ อป.");
    expect(summary?.getCell("B9").value).toBe("บาท");
    expect(summary?.getCell("B13").value).toBe(130_000_000);

    const monthly = workbook.getWorksheet("รายเดือน");
    expect(monthly?.columnCount).toBe(2);
    expect(monthly?.getCell("B1").value).toBe("รายจ่าย (บาท)");
    expect(monthly?.getCell("B2").value).toBe(60_000_000);
    expect(workbook.getWorksheet("โครงสร้าง อป.")?.columnCount).toBe(4);
  });
});
