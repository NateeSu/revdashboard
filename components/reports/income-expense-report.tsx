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

const chartConfig = {
  revenue: { label: "รายได้", color: "var(--chart-2)" },
  expense: { label: "รายจ่าย", color: "var(--chart-4)" },
  net: { label: "กำไรสุทธิ", color: "var(--chart-1)" },
} satisfies ChartConfig;

function toMillion(value: string | null): number | null {
  return value === null ? null : Number(value) / 1_000_000;
}

function displayMillion(value: string | null): string {
  const number = toMillion(value);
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
  icon: Icon,
  tone,
}: {
  title: string;
  description: string;
  value: string;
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
          <span className="ml-1 text-xs font-normal text-muted-foreground">ล้านบาท</span>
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

function MonthlyChart({ report }: { report: IncomeExpenseReport }) {
  const data = report.monthly.map((item) => ({
    month: formatThaiMonthShort(Number(item.periodMonth.slice(5, 7))),
    revenue: toMillion(item.revenueBaht),
    expense: toMillion(item.expenseBaht),
    net: toMillion(item.netBaht),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {report.mode === "combined"
            ? "แนวโน้มรายได้ รายจ่าย และกำไรสุทธิ"
            : "แนวโน้มรายจ่ายรายเดือน"}
        </CardTitle>
        <CardDescription>หน่วย: ล้านบาท · มกราคมถึงเดือนที่เลือก</CardDescription>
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

function OrganizationChart({ report }: { report: IncomeExpenseReport }) {
  const data = report.rows
    .filter((row) => row.level === "department")
    .map((row) => ({
      label: row.label,
      revenue: toMillion(row.revenueBaht),
      expense: toMillion(row.expenseBaht),
    }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>เปรียบเทียบระดับฝ่าย</CardTitle>
        <CardDescription>
          {report.mode === "combined" ? "รายได้เทียบรายจ่ายสะสม" : "รายจ่ายสะสมของ อป.1 และ อป.2"}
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

function ReportTable({ report }: { report: IncomeExpenseReport }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card className={cn(expanded && "fixed inset-3 z-50 overflow-hidden bg-background shadow-2xl")}>
      <CardHeader>
        <CardTitle>รายละเอียดตามโครงสร้าง อป.</CardTitle>
        <CardDescription>
          ระดับกลุ่ม ฝ่าย ค่าใช้จ่ายตรงฝ่าย และส่วนงาน · หน่วย: ล้านบาท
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
                <TableHead className="text-right">กำไรสุทธิ</TableHead>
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
                      {displayMillion(row.revenueBaht)}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right font-mono tabular-nums">
                    {displayMillion(row.expenseBaht)}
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
                      {displayMillion(row.ebitdaBaht)}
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
                      {displayMillion(row.netBaht)}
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
          <div className="grid gap-3 sm:grid-cols-3">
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
          </div>
          <div className="flex items-start gap-3 rounded-lg border bg-card px-3 py-2.5">
            <Checkbox
              id={excludeMspCheckboxId}
              checked={excludeMsp}
              onCheckedChange={updateExcludeMsp}
              aria-label="ไม่รวมค่าใช้จ่ายตอบแทนแรงงาน - MSP"
              className="mt-0.5"
            />
            <label className="cursor-pointer" htmlFor={excludeMspCheckboxId}>
              <span className="block text-sm font-medium">ไม่รวมค่าใช้จ่ายตอบแทนแรงงาน - MSP</span>
              <span className="block text-xs text-muted-foreground">
                มีผลกับยอดรวม กราฟ และตารางทั้งหมด
              </span>
            </label>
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
                value={displayMillion(report.totals.revenueBaht)}
                icon={CircleDollarSignIcon}
              />
            ) : null}
            <MetricCard
              title="รายจ่ายสะสม"
              description="ก่อนปันส่วน"
              value={displayMillion(report.totals.expenseBaht)}
              icon={WalletCardsIcon}
            />
            {mode === "combined" ? (
              <MetricCard
                title="กำไรสุทธิ"
                description="รายได้หักรายจ่าย"
                value={displayMillion(report.totals.netBaht)}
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
                    : formatPercent(report.totals.expenseToRevenuePercent).replace("%", "")
                }
                icon={ScaleIcon}
              />
            ) : (
              <MetricCard
                title="เดือนล่าสุด"
                description="รายจ่ายของเดือนที่เลือก"
                value={displayMillion(report.monthly.at(-1)?.expenseBaht ?? null)}
                icon={CalendarRangeIcon}
              />
            )}
          </div>
          <div className="grid gap-4 2xl:grid-cols-[1.45fr_1fr]">
            <MonthlyChart report={report} />
            <OrganizationChart report={report} />
          </div>
          <ReportTable report={report} />
        </>
      ) : null}
    </div>
  );
}
