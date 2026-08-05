import {
  incomeExpenseMoneyUnitLabel,
  incomeExpenseMoneyValue,
  type IncomeExpenseMoneyUnit,
} from "@/lib/expenses/reporting";
import type { IncomeExpenseReport, IncomeExpenseReportRow } from "@/lib/query/income-expense";
import {
  formatBuddhistYear,
  formatThaiMonthName,
  formatThaiMonthShort,
} from "@/lib/revenue/reporting-period";

export type IncomeExpenseExportInput = {
  report: IncomeExpenseReport;
  moneyUnit: IncomeExpenseMoneyUnit;
  exportedAt?: Date;
};

const moneyFormat = "#,##0.00;[Red]-#,##0.00";
const percentFormat = "0.00%;[Red]-0.00%";
const titleFill = "FF222D32";
const headerFill = "FFF2C94C";
const borderColor = "FFE2E8F0";

function percentage(value: string | null): number | null {
  return value === null ? null : Number(value) / 100;
}

function exportTimestamp(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}${get("month")}${get("day")}_${get("hour")}${get("minute")}${get("second")}`;
}

function selectedCategoryLabel(report: IncomeExpenseReport): string {
  if (report.selectedExpenseCategories.length === 0) return "ทุกหมวด";
  return report.selectedExpenseCategories
    .map((code) => {
      const category = report.categories.find((item) => item.code === code);
      return category ? `${code} · ${category.label}` : code;
    })
    .join(", ");
}

function levelLabel(level: IncomeExpenseReportRow["level"]): string {
  if (level === "group") return "กลุ่ม";
  if (level === "department") return "ฝ่าย";
  if (level === "overhead") return "ค่าใช้จ่ายตรงฝ่าย";
  return "ส่วนงาน";
}

function styleTitle(cell: import("exceljs").Cell) {
  cell.font = { name: "Aptos Display", size: 18, bold: true, color: { argb: "FFFFFFFF" } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: titleFill } };
  cell.alignment = { vertical: "middle", horizontal: "left" };
}

function styleHeader(row: import("exceljs").Row) {
  row.height = 34;
  row.eachCell((cell) => {
    cell.font = { name: "Aptos", bold: true, color: { argb: "FF111827" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: headerFill } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { bottom: { style: "medium", color: { argb: "FFD19A00" } } };
  });
}

function styleDataRow(row: import("exceljs").Row) {
  row.eachCell((cell) => {
    cell.font = { name: "Aptos", size: 10 };
    cell.border = { bottom: { style: "hair", color: { argb: borderColor } } };
    cell.alignment = { vertical: "middle" };
  });
}

function addSummarySheet(
  workbook: import("exceljs").Workbook,
  input: Required<IncomeExpenseExportInput>
) {
  const { report, moneyUnit, exportedAt } = input;
  const unitLabel = incomeExpenseMoneyUnitLabel(moneyUnit);
  const combined = report.mode === "combined";
  const titleText = combined ? "รายได้-รายจ่าย ภายใต้ อป." : "ภาพรวมรายจ่าย ภายใต้ อป.";
  const sheet = workbook.addWorksheet("สรุป", {
    properties: { defaultRowHeight: 20 },
    pageSetup: {
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });
  sheet.views = [{ state: "frozen", ySplit: 12, showGridLines: false }];

  sheet.mergeCells("A1:D1");
  const title = sheet.getCell("A1");
  title.value = titleText;
  styleTitle(title);
  sheet.getRow(1).height = 34;

  sheet.mergeCells("A2:D2");
  const subtitle = sheet.getCell("A2");
  subtitle.value = `${report.organization.label} · มกราคม–${formatThaiMonthName(report.reportYear, report.throughMonth)} ${formatBuddhistYear(report.reportYear)}`;
  subtitle.font = { name: "Aptos", size: 11, color: { argb: "FF334155" } };
  subtitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };

  const metadata: Array<[string, string | Date]> = [
    ["รูปแบบรายงาน", combined ? "รายได้-รายจ่าย" : "ภาพรวมรายจ่าย"],
    ["ปีรายงาน", formatBuddhistYear(report.reportYear)],
    ["ถึงเดือน", formatThaiMonthName(report.reportYear, report.throughMonth)],
    ["หมวดรายจ่าย", selectedCategoryLabel(report)],
    [
      "ค่าใช้จ่ายตอบแทนแรงงาน - MSP",
      report.excludeMspLaborExpense ? "ไม่รวมในการคำนวณ" : "รวมในการคำนวณ",
    ],
    ["หน่วยเงิน", unitLabel],
    ["วันที่เวลา Export", exportedAt],
  ];
  metadata.forEach(([label, value], index) => {
    const rowNumber = index + 4;
    const row = sheet.getRow(rowNumber);
    row.getCell(1).value = label;
    sheet.mergeCells(`B${rowNumber}:D${rowNumber}`);
    row.getCell(2).value = value;
    row.getCell(1).font = { bold: true, color: { argb: "FF475569" } };
    row.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3D6" } };
    if (value instanceof Date) row.getCell(2).numFmt = "dd/mm/yyyy hh:mm:ss";
  });

  const headerRowNumber = 12;
  const header = sheet.getRow(headerRowNumber);
  header.values = ["ตัวชี้วัด", "ค่า", "หน่วย", "คำอธิบาย"];
  styleHeader(header);

  const metrics: Array<[string, number | null, string, string]> = [];
  if (combined) {
    metrics.push([
      "รายได้สะสม",
      incomeExpenseMoneyValue(report.totals.revenueBaht, moneyUnit),
      unitLabel,
      "ถึงเดือนที่ใช้เปรียบเทียบ",
    ]);
  }
  metrics.push([
    "รายจ่ายสะสม",
    incomeExpenseMoneyValue(report.totals.expenseBaht, moneyUnit),
    unitLabel,
    "ก่อนปันส่วน",
  ]);
  if (combined) {
    metrics.push(
      [
        "EBITDA",
        incomeExpenseMoneyValue(report.totals.ebitdaBaht, moneyUnit),
        unitLabel,
        "กำไรก่อนดอกเบี้ย ภาษี ค่าเสื่อมราคา และค่าตัดจำหน่าย",
      ],
      [
        "EBT (กำไรก่อนหักภาษีเงินได้)",
        incomeExpenseMoneyValue(report.totals.netBaht, moneyUnit),
        unitLabel,
        "รายได้หักรายจ่ายก่อนภาษีเงินได้",
      ],
      [
        "สัดส่วนรายจ่ายต่อรายได้",
        percentage(report.totals.expenseToRevenuePercent),
        "%",
        "ยิ่งต่ำยิ่งดี",
      ]
    );
  } else {
    metrics.push([
      "รายจ่ายเดือนล่าสุด",
      incomeExpenseMoneyValue(report.monthly.at(-1)?.expenseBaht ?? null, moneyUnit),
      unitLabel,
      "รายจ่ายของเดือนที่เลือก",
    ]);
  }

  metrics.forEach(([label, value, unit, description], index) => {
    const row = sheet.getRow(headerRowNumber + index + 1);
    row.values = [label, value, unit, description];
    styleDataRow(row);
    row.getCell(2).alignment = { vertical: "middle", horizontal: "right" };
    row.getCell(2).numFmt = unit === "%" ? percentFormat : moneyFormat;
  });

  sheet.getColumn(1).width = 34;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(3).width = 14;
  sheet.getColumn(4).width = 52;
  sheet.pageSetup.printArea = `A1:D${headerRowNumber + metrics.length}`;
  return sheet;
}

function addMonthlySheet(
  workbook: import("exceljs").Workbook,
  input: Required<IncomeExpenseExportInput>
) {
  const { report, moneyUnit } = input;
  const unitLabel = incomeExpenseMoneyUnitLabel(moneyUnit);
  const combined = report.mode === "combined";
  const sheet = workbook.addWorksheet("รายเดือน", {
    properties: { defaultRowHeight: 20 },
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.views = [{ state: "frozen", ySplit: 1, showGridLines: false }];
  const header = sheet.getRow(1);
  header.values = combined
    ? [
        "เดือน",
        `รายได้ (${unitLabel})`,
        `รายจ่าย (${unitLabel})`,
        `EBT (กำไรก่อนหักภาษีเงินได้) (${unitLabel})`,
      ]
    : ["เดือน", `รายจ่าย (${unitLabel})`];
  styleHeader(header);

  report.monthly.forEach((item, index) => {
    const month = Number(item.periodMonth.slice(5, 7));
    const row = sheet.getRow(index + 2);
    row.values = combined
      ? [
          `${formatThaiMonthShort(month)} ${formatBuddhistYear(report.reportYear)}`,
          incomeExpenseMoneyValue(item.revenueBaht, moneyUnit),
          incomeExpenseMoneyValue(item.expenseBaht, moneyUnit),
          incomeExpenseMoneyValue(item.netBaht, moneyUnit),
        ]
      : [
          `${formatThaiMonthShort(month)} ${formatBuddhistYear(report.reportYear)}`,
          incomeExpenseMoneyValue(item.expenseBaht, moneyUnit),
        ];
    styleDataRow(row);
    for (let column = 2; column <= (combined ? 4 : 2); column += 1) {
      row.getCell(column).numFmt = moneyFormat;
      row.getCell(column).alignment = { vertical: "middle", horizontal: "right" };
    }
  });

  const lastRow = report.monthly.length + 1;
  sheet.getColumn(1).width = 18;
  for (let column = 2; column <= (combined ? 4 : 2); column += 1)
    sheet.getColumn(column).width = 30;
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: lastRow, column: combined ? 4 : 2 },
  };
  sheet.pageSetup.printArea = `A1:${combined ? "D" : "B"}${lastRow}`;
  return sheet;
}

function addOrganizationSheet(
  workbook: import("exceljs").Workbook,
  input: Required<IncomeExpenseExportInput>
) {
  const { report, moneyUnit } = input;
  const unitLabel = incomeExpenseMoneyUnitLabel(moneyUnit);
  const combined = report.mode === "combined";
  const sheet = workbook.addWorksheet("โครงสร้าง อป.", {
    properties: { defaultRowHeight: 20 },
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.views = [{ state: "frozen", xSplit: 2, ySplit: 1, showGridLines: false }];
  const header = sheet.getRow(1);
  header.values = combined
    ? [
        "ระดับ",
        "หน่วยงาน",
        "ศูนย์ต้นทุน",
        `รายได้ (${unitLabel})`,
        `รายจ่าย (${unitLabel})`,
        `EBITDA (${unitLabel})`,
        `EBT (กำไรก่อนหักภาษีเงินได้) (${unitLabel})`,
      ]
    : ["ระดับ", "หน่วยงาน", "ศูนย์ต้นทุน", `รายจ่าย (${unitLabel})`];
  styleHeader(header);

  report.rows.forEach((item, index) => {
    const row = sheet.getRow(index + 2);
    row.values = combined
      ? [
          levelLabel(item.level),
          item.label,
          item.costCenter,
          incomeExpenseMoneyValue(item.revenueBaht, moneyUnit),
          incomeExpenseMoneyValue(item.expenseBaht, moneyUnit),
          incomeExpenseMoneyValue(item.ebitdaBaht, moneyUnit),
          incomeExpenseMoneyValue(item.netBaht, moneyUnit),
        ]
      : [
          levelLabel(item.level),
          item.label,
          item.costCenter,
          incomeExpenseMoneyValue(item.expenseBaht, moneyUnit),
        ];
    styleDataRow(row);
    row.getCell(2).alignment = {
      vertical: "middle",
      horizontal: "left",
      indent:
        item.level === "section" || item.level === "overhead"
          ? 2
          : item.level === "department"
            ? 1
            : 0,
    };
    for (let column = 4; column <= (combined ? 7 : 4); column += 1) {
      row.getCell(column).numFmt = moneyFormat;
      row.getCell(column).alignment = { vertical: "middle", horizontal: "right" };
    }
    if (item.level === "department") {
      row.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3D6" } };
        cell.font = { name: "Aptos", size: 10, bold: true };
      });
    }
    if (item.level === "group") {
      row.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC6EFCE" } };
        cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: "FF166534" } };
        cell.border = { top: { style: "double", color: { argb: "FF15803D" } } };
      });
      row.height = 26;
    }
  });

  const lastRow = report.rows.length + 1;
  sheet.getColumn(1).width = 20;
  sheet.getColumn(2).width = 42;
  sheet.getColumn(3).width = 18;
  for (let column = 4; column <= (combined ? 7 : 4); column += 1)
    sheet.getColumn(column).width = 28;
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: lastRow, column: combined ? 7 : 4 },
  };
  sheet.pageSetup.printArea = `A1:${combined ? "G" : "D"}${lastRow}`;
  return sheet;
}

export async function buildIncomeExpenseWorkbook(input: IncomeExpenseExportInput) {
  const ExcelJSModule = await import("exceljs");
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  const exportedAt = input.exportedAt ?? new Date();
  const normalizedInput: Required<IncomeExpenseExportInput> = { ...input, exportedAt };
  const reportName = input.report.mode === "combined" ? "รายได้-รายจ่าย" : "ภาพรวมรายจ่าย";

  workbook.creator = "Revenue Dashboard";
  workbook.created = exportedAt;
  workbook.modified = exportedAt;
  workbook.subject = `${reportName} ${formatBuddhistYear(input.report.reportYear)}`;

  addSummarySheet(workbook, normalizedInput);
  addMonthlySheet(workbook, normalizedInput);
  addOrganizationSheet(workbook, normalizedInput);
  return workbook;
}

export async function downloadIncomeExpenseWorkbook(input: IncomeExpenseExportInput) {
  const exportedAt = input.exportedAt ?? new Date();
  const workbook = await buildIncomeExpenseWorkbook({ ...input, exportedAt });
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const reportName = input.report.mode === "combined" ? "รายได้-รายจ่าย" : "ภาพรวมรายจ่าย";
  const unitLabel = incomeExpenseMoneyUnitLabel(input.moneyUnit);
  const filename = `${reportName}_พศ${input.report.reportYear + 543}_ถึงเดือน${String(input.report.throughMonth).padStart(2, "0")}_หน่วย${unitLabel}_${exportTimestamp(exportedAt)}.xlsx`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
  return filename;
}
