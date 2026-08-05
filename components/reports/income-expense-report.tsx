"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  CalendarRangeIcon,
  CircleDollarSignIcon,
  Maximize2Icon,
  Minimize2Icon,
  ReceiptTextIcon,
  ScaleIcon,
  WalletCardsIcon,
  type LucideIcon,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { IncomeExpenseExportButton } from "@/components/reports/income-expense-export-button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  endMonthNumber,
  fetchIncomeExpenseReport,
  type IncomeExpenseAvailableYear,
  type IncomeExpenseMode,
  type IncomeExpenseReport,
} from "@/lib/query/income-expense";
import { formatMoney, formatPercent } from "@/lib/revenue/formatters";
import {
  formatBuddhistYear,
  formatThaiMonthName,
  formatThaiMonthShort,
} from "@/lib/revenue/reporting-period";
import { cn } from "@/lib/utils";
import {
  incomeExpenseMoneyUnitLabel,
  incomeExpenseMoneyValue,
  parseIncomeExpenseMoneyUnit,
  type IncomeExpenseMoneyUnit,
} from "@/lib/expenses/reporting";

const chartConfig = {
  revenue: { label: "รายได้", color: "var(--chart-2)" },
  expense: { label: "รายจ่าย", color: "var(--chart-4)" },
  net: { label: "EBT (กำไรก่อนหักภาษีเงินได้)", color: "var(--chart-1)" },
} satisfies ChartConfig;

function displayMoney(value: string | null, moneyUnit: IncomeExpenseMoneyUnit): string {
  const number = incomeExpenseMoneyValue(value, moneyUnit);
  return number === null ? "—" : formatMoney(number);
}

function monthLabel(value: string | null): string {
  if (!value) return "ไม่มีข้อมูล";
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return `${formatThaiMonthName(year, month)} ${year + 543}`;
}

function MetricCard({
  title,
  description,
  value,
  suffix,
  icon: Icon,
  tone,
}: {
  title: string;
  description: string;
  value: string;
  suffix?: string;
  icon: LucideIcon;
  tone?: "positive" | "negative";
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          <Icon className="text-primary" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <p
          className={cn(
            "font-mono text-2xl font-bold tabular-nums",
            tone === "positive" && "text-success",
            tone === "negative" && "text-destructive"
          )}
        >
          {value}
          {suffix ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground">{suffix}</span>
          ) : null}
        </p>
      </CardContent>
    </Card>
  );
}

function PeriodStatus({ report }: { report: IncomeExpenseReport }) {
  return (
    <Alert>
      <CalendarRangeIcon />
      <AlertTitle>สถานะช่วงข้อมูล</AlertTitle>
      <AlertDescription className="mt-2 flex flex-wrap gap-2">
        {report.mode === "combined" ? (
          <Badge variant="outline">
            รายได้ล่าสุด: {monthLabel(report.periods.revenueEndMonth)}
          </Badge>
        ) : null}
        <Badge variant="outline">รายจ่ายล่าสุด: {monthLabel(report.periods.expenseEndMonth)}</Badge>
        {report.mode === "combined" ? (
          <Badge variant={report.periods.hasMismatch ? "warning" : "success"}>
            เปรียบเทียบถึง: {monthLabel(report.periods.selectedEndMonth)}
          </Badge>
        ) : (
          <Badge variant="success">รายงานถึง: {monthLabel(report.periods.selectedEndMonth)}</Badge>
        )}
        <span className="basis-full text-xs text-muted-foreground">
          รายจ่ายเป็นข้อมูลก่อนปันส่วน ค่าใช้จ่ายตรงฝ่ายจะแสดงแยกจากส่วนงานและไม่นำไปกระจายซ้ำ
        </span>
      </AlertDescription>
    </Alert>
  );
}

function MonthlyChart({
  report,
  moneyUnit,
}: {
  report: IncomeExpenseReport;
  moneyUnit: IncomeExpenseMoneyUnit;
}) {
  const data = report.monthly.map((item) => ({
    month: formatThaiMonthShort(Number(item.periodMonth.slice(5, 7))),
    revenue: incomeExpenseMoneyValue(item.revenueBaht, moneyUnit),
    expense: incomeExpenseMoneyValue(item.expenseBaht, moneyUnit),
    net: incomeExpenseMoneyValue(item.netBaht, moneyUnit),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {report.mode === "combined"
            ? "แนวโน้มรายได้ รายจ่าย และ EBT (กำไรก่อนหักภาษีเงินได้)"
            : "แนวโน้มรายจ่ายรายเดือน"}
        </CardTitle>
        <CardDescription>
          หน่วย: {incomeExpenseMoneyUnitLabel(moneyUnit)} · มกราคมถึงเดือนที่เลือก
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer
          config={chartConfig}
          className="h-[360px] w-full"
          initialDimension={{ width: 900, height: 360 }}
        >
          <ComposedChart data={data} margin={{ top: 20, right: 20, left: 6, bottom: 6 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} width={64} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            {report.mode === "combined" ? (
              <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} />
            ) : null}
            <Bar dataKey="expense" fill="var(--color-expense)" radius={[4, 4, 0, 0]} />
            {report.mode === "combined" ? (
              <Line dataKey="net" stroke="var(--color-net)" strokeWidth={3} dot={{ r: 3 }} />
            ) : null}
          </ComposedChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

function OrganizationChart({
  report,
  moneyUnit,
}: {
  report: IncomeExpenseReport;
  moneyUnit: IncomeExpenseMoneyUnit;
}) {
  const data = report.rows
    .filter((row) => row.level === "department")
    .map((row) => ({
      label: row.label,
      revenue: incomeExpenseMoneyValue(row.revenueBaht, moneyUnit),
      expense: incomeExpenseMoneyValue(row.expenseBaht, moneyUnit),
    }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>เปรียบเทียบระดับฝ่าย</CardTitle>
        <CardDescription>
          {report.mode === "combined" ? "รายได้เทียบรายจ่ายสะสม" : "รายจ่ายสะสมของ อป.1 และ อป.2"}
          {` · หน่วย: ${incomeExpenseMoneyUnitLabel(moneyUnit)}`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer
          config={chartConfig}
          className="h-[360px] w-full"
          initialDimension={{ width: 600, height: 360 }}
        >
          <ComposedChart data={data} margin={{ top: 20, right: 20, left: 6, bottom: 6 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} width={64} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            {report.mode === "combined" ? (
              <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} />
            ) : null}
            <Bar dataKey="expense" fill="var(--color-expense)" radius={[4, 4, 0, 0]} />
          </ComposedChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

function ReportTable({
  report,
  moneyUnit,
}: {
  report: IncomeExpenseReport;
  moneyUnit: IncomeExpenseMoneyUnit;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card className={cn(expanded && "fixed inset-3 z-50 overflow-hidden bg-background shadow-2xl")}>
      <CardHeader>
        <CardTitle>รายละเอียดตามโครงสร้าง อป.</CardTitle>
        <CardDescription>
          ระดับกลุ่ม ฝ่าย ค่าใช้จ่ายตรงฝ่าย และส่วนงาน · หน่วย:{" "}
          {incomeExpenseMoneyUnitLabel(moneyUnit)}
        </CardDescription>
        <CardAction>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setExpanded((value) => !value)}
            aria-label={expanded ? "ย่อรายงาน" : "ขยายเต็มหน้าจอ"}
          >
            {expanded ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className={cn("overflow-auto", expanded && "h-[calc(100vh-8rem)]")}>
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-background">
            <TableRow>
              <TableHead>หน่วยงาน</TableHead>
              <TableHead>ศูนย์ต้นทุน</TableHead>
              {report.mode === "combined" ? (
                <TableHead className="text-right">รายได้</TableHead>
              ) : null}
              <TableHead className="text-right">รายจ่าย</TableHead>
              {report.mode === "combined" ? (
                <TableHead className="text-right">EBITDA</TableHead>
              ) : null}
              {report.mode === "combined" ? (
                <TableHead className="text-right">EBT (กำไรก่อนหักภาษีเงินได้)</TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.rows.map((row) => {
              const ebitda = row.ebitdaBaht === null ? 0 : Number(row.ebitdaBaht);
              const net = row.netBaht === null ? 0 : Number(row.netBaht);
              return (
                <TableRow
                  key={row.key}
                  className={cn(
                    row.level === "group" && "bg-primary/8 font-bold",
                    row.level === "department" && "bg-muted/50 font-semibold"
                  )}
                >
                  <TableCell
                    className={cn(
                      row.level === "section" || row.level === "overhead"
                        ? "pl-10"
                        : row.level === "department"
                          ? "pl-6"
                          : ""
                    )}
                  >
                    <div>{row.label}</div>
                    {row.level === "overhead" ? (
                      <Badge variant="outline" className="mt-1">
                        ค่าใช้จ่ายตรงฝ่าย
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {row.costCenter ?? "—"}
                  </TableCell>
                  {report.mode === "combined" ? (
                    <TableCell className="text-right font-mono tabular-nums">
                      {displayMoney(row.revenueBaht, moneyUnit)}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right font-mono tabular-nums">
                    {displayMoney(row.expenseBaht, moneyUnit)}
                  </TableCell>
                  {report.mode === "combined" ? (
                    <TableCell
                      className={cn(
                        "text-right font-mono font-semibold tabular-nums",
                        ebitda > 0 && "text-success",
                        ebitda < 0 && "text-destructive"
                      )}
                    >
                      {ebitda > 0 ? "+" : ""}
                      {displayMoney(row.ebitdaBaht, moneyUnit)}
                    </TableCell>
                  ) : null}
                  {report.mode === "combined" ? (
                    <TableCell
                      className={cn(
                        "text-right font-mono font-semibold tabular-nums",
                        net > 0 && "text-success",
                        net < 0 && "text-destructive"
                      )}
                    >
                      {net > 0 ? "+" : ""}
                      {displayMoney(row.netBaht, moneyUnit)}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function IncomeExpenseReportView({
  availableYears,
  mode,
}: {
  availableYears: IncomeExpenseAvailableYear[];
  mode: IncomeExpenseMode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const usableYears = useMemo(
    () =>
      availableYears.filter((item) => item.has_expense && (mode === "expense" || item.has_revenue)),
    [availableYears, mode]
  );
  const requestedYear = Number(searchParams.get("year"));
  const selectedYear =
    usableYears.find((item) => item.report_year === requestedYear) ?? usableYears[0];
  const maxMonth =
    mode === "expense"
      ? endMonthNumber(selectedYear?.expense_end_month ?? null)
      : endMonthNumber(selectedYear?.common_end_month ?? null);
  const requestedMonth = Number(searchParams.get("month"));
  const month =
    requestedMonth >= 1 && requestedMonth <= (maxMonth ?? 0) ? requestedMonth : (maxMonth ?? 1);
  const category = searchParams.get("category") ?? "all";
  const categories = category === "all" ? [] : [category];
  const excludeMsp = searchParams.get("excludeMsp") !== "false";
  const moneyUnit = parseIncomeExpenseMoneyUnit(searchParams.get("unit"));
  const excludeMspCheckboxId = `exclude-msp-${mode}`;

  const query = useQuery({
    queryKey: ["income-expense", mode, selectedYear?.report_year, month, category, excludeMsp],
    queryFn: ({ signal }) =>
      fetchIncomeExpenseReport(
        selectedYear!.report_year,
        month,
        categories,
        mode,
        excludeMsp,
        signal
      ),
    enabled: Boolean(selectedYear),
  });

  useEffect(() => {
    if (!selectedYear) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("year", String(selectedYear.report_year));
    params.set("month", String(month));
    if (params.toString() !== searchParams.toString())
      router.replace(`${pathname}?${params}`, { scroll: false });
  }, [month, pathname, router, searchParams, selectedYear]);

  function update(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set(key, value);
    if (key === "year") params.delete("month");
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  function updateExcludeMsp(checked: boolean) {
    const params = new URLSearchParams(searchParams.toString());
    if (checked) params.delete("excludeMsp");
    else params.set("excludeMsp", "false");
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  function updateMoneyUnit(value: IncomeExpenseMoneyUnit) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "million") params.delete("unit");
    else params.set("unit", value);
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  if (!selectedYear) {
    return (
      <Alert>
        <ReceiptTextIcon />
        <AlertTitle>ยังไม่มีข้อมูลพร้อมใช้</AlertTitle>
        <AlertDescription>
          กรุณานำเข้าและเผยแพร่ไฟล์รายจ่าย
          {mode === "combined" ? " พร้อมข้อมูลรายได้ในปีเดียวกัน" : ""}
        </AlertDescription>
      </Alert>
    );
  }

  const report = query.data;
  const net =
    report?.totals.netBaht === null || report?.totals.netBaht === undefined
      ? null
      : Number(report.totals.netBaht);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold">
            {mode === "combined" ? "รายได้-รายจ่าย ภายใต้ อป." : "ภาพรวมรายจ่าย ภายใต้ อป."}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            วิเคราะห์ตรงกันทั้งปี เดือน ส่วนงาน ฝ่าย และกลุ่ม อป.
          </p>
        </div>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-1 text-xs text-muted-foreground">
              ปี
              <NativeSelect
                value={String(selectedYear.report_year)}
                onChange={(event) => update("year", event.target.value)}
              >
                {usableYears.map((item) => (
                  <NativeSelectOption key={item.report_year} value={String(item.report_year)}>
                    {formatBuddhistYear(item.report_year)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              ถึงเดือน
              <NativeSelect
                value={String(month)}
                onChange={(event) => update("month", event.target.value)}
              >
                {Array.from({ length: maxMonth ?? 1 }, (_, index) => index + 1).map((item) => (
                  <NativeSelectOption key={item} value={String(item)}>
                    {formatThaiMonthName(selectedYear.report_year, item)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              หมวดรายจ่าย
              <NativeSelect
                value={category}
                onChange={(event) => update("category", event.target.value)}
              >
                <NativeSelectOption value="all">ทุกหมวด</NativeSelectOption>
                {(report?.categories ?? []).map((item) => (
                  <NativeSelectOption key={item.code} value={item.code}>
                    {item.code} · {item.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              หน่วยเงิน
              <NativeSelect
                value={moneyUnit}
                onChange={(event) =>
                  updateMoneyUnit(parseIncomeExpenseMoneyUnit(event.target.value))
                }
              >
                <NativeSelectOption value="million">ล้านบาท</NativeSelectOption>
                <NativeSelectOption value="baht">บาท</NativeSelectOption>
              </NativeSelect>
            </label>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
            <div className="flex flex-1 items-start gap-3 rounded-lg border bg-card px-3 py-2.5">
              <Checkbox
                id={excludeMspCheckboxId}
                checked={excludeMsp}
                onCheckedChange={updateExcludeMsp}
                aria-label="ไม่รวมค่าใช้จ่ายตอบแทนแรงงาน - MSP"
                className="mt-0.5"
              />
              <label className="cursor-pointer" htmlFor={excludeMspCheckboxId}>
                <span className="block text-sm font-medium">
                  ไม่รวมค่าใช้จ่ายตอบแทนแรงงาน - MSP
                </span>
                <span className="block text-xs text-muted-foreground">
                  มีผลกับยอดรวม กราฟ และตารางทั้งหมด
                </span>
              </label>
            </div>
            <IncomeExpenseExportButton report={report ?? null} moneyUnit={moneyUnit} />
          </div>
        </div>
      </div>

      {query.isLoading ? (
        <div className="grid gap-4">
          <Skeleton className="h-24" />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-32" />
            ))}
          </div>
          <Skeleton className="h-[420px]" />
        </div>
      ) : null}
      {query.error ? (
        <Alert variant="destructive">
          <AlertTitle>โหลดรายงานไม่สำเร็จ</AlertTitle>
          <AlertDescription>{query.error.message}</AlertDescription>
        </Alert>
      ) : null}
      {report ? (
        <>
          <PeriodStatus report={report} />
          <div className={cn("grid gap-4 md:grid-cols-2", mode === "combined" && "xl:grid-cols-4")}>
            {mode === "combined" ? (
              <MetricCard
                title="รายได้สะสม"
                description="ถึงเดือนที่ใช้เปรียบเทียบ"
                value={displayMoney(report.totals.revenueBaht, moneyUnit)}
                suffix={incomeExpenseMoneyUnitLabel(moneyUnit)}
                icon={CircleDollarSignIcon}
              />
            ) : null}
            <MetricCard
              title="รายจ่ายสะสม"
              description="ก่อนปันส่วน"
              value={displayMoney(report.totals.expenseBaht, moneyUnit)}
              suffix={incomeExpenseMoneyUnitLabel(moneyUnit)}
              icon={WalletCardsIcon}
            />
            {mode === "combined" ? (
              <MetricCard
                title="EBT (กำไรก่อนหักภาษีเงินได้)"
                description="รายได้หักรายจ่ายก่อนภาษีเงินได้"
                value={displayMoney(report.totals.netBaht, moneyUnit)}
                suffix={incomeExpenseMoneyUnitLabel(moneyUnit)}
                icon={net !== null && net >= 0 ? ArrowUpRightIcon : ArrowDownRightIcon}
                tone={net === null ? undefined : net >= 0 ? "positive" : "negative"}
              />
            ) : null}
            {mode === "combined" ? (
              <MetricCard
                title="สัดส่วนรายจ่ายต่อรายได้"
                description="ยิ่งต่ำยิ่งดี"
                value={
                  report.totals.expenseToRevenuePercent === null
                    ? "—"
                    : formatPercent(report.totals.expenseToRevenuePercent)
                }
                icon={ScaleIcon}
              />
            ) : (
              <MetricCard
                title="เดือนล่าสุด"
                description="รายจ่ายของเดือนที่เลือก"
                value={displayMoney(report.monthly.at(-1)?.expenseBaht ?? null, moneyUnit)}
                suffix={incomeExpenseMoneyUnitLabel(moneyUnit)}
                icon={CalendarRangeIcon}
              />
            )}
          </div>
          <div className="grid gap-4 2xl:grid-cols-[1.45fr_1fr]">
            <MonthlyChart report={report} moneyUnit={moneyUnit} />
            <OrganizationChart report={report} moneyUnit={moneyUnit} />
          </div>
          <ReportTable report={report} moneyUnit={moneyUnit} />
        </>
      ) : null}
    </div>
  );
}
