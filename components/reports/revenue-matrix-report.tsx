"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarRangeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EraserIcon,
  InfoIcon,
  ListFilterIcon,
  Rows3Icon,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { MultiSelectFilter } from "@/components/filters/multi-select-filter";
import { ReportExportButton } from "@/components/reports/report-export-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchDimensionOptions } from "@/lib/query/dashboard";
import { fetchRevenueMatrixReport, type RevenueMatrixReport } from "@/lib/query/reports";
import { formatMoney } from "@/lib/revenue/formatters";
import {
  formatBuddhistYear,
  formatThaiMonthName,
  getReportEndMonth,
  resolveReportingPeriodFromSearch,
  type AvailableYear,
} from "@/lib/revenue/reporting-period";
import { formatReportPeriodRange, getReportFilterDetails } from "@/lib/revenue/report-scope";
import type { RevenueFilters } from "@/lib/revenue/types";
import {
  filterParamMap,
  readFilters,
  type FilterKey,
  writeFilter,
} from "@/lib/revenue/url-filters";

type DimensionOption = Awaited<ReturnType<typeof fetchDimensionOptions>>[number];

type HorizontalScrollState = {
  isOverflowing: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
};

const initialHorizontalScrollState: HorizontalScrollState = {
  isOverflowing: false,
  canScrollLeft: false,
  canScrollRight: false,
};

type FacetConfig = {
  key: FilterKey;
  label: string;
  field: keyof DimensionOption;
};

const serviceFacets: FacetConfig[] = [
  { key: "businessGroups", label: "กลุ่มธุรกิจ", field: "business_group" },
  { key: "serviceGroups", label: "กลุ่มบริการ", field: "service_group" },
  { key: "serviceNames", label: "รายบริการ", field: "service_name" },
];

const areaFacets: FacetConfig[] = [
  { key: "unitNames", label: "ฝ่าย", field: "unit_name" },
  { key: "sectionNames", label: "ส่วนงาน", field: "section_name" },
];

const reportFacets = [...serviceFacets, ...areaFacets];

const downstreamFilters: Partial<Record<FilterKey, FilterKey[]>> = {
  businessGroups: ["serviceGroups", "serviceNames"],
  serviceGroups: ["serviceNames"],
  unitNames: ["sectionNames"],
};

function getFacetOptions(config: FacetConfig, options: DimensionOption[], filters: RevenueFilters) {
  return Array.from(
    new Set(
      options
        .filter((row) =>
          reportFacets.every((other) => {
            if (other.key === config.key) return true;
            const selected = filters[other.key];
            return !selected?.length || selected.includes(String(row[other.field]));
          })
        )
        .map((row) => String(row[config.field]))
    )
  ).sort((a, b) => a.localeCompare(b, "th"));
}

function ReportFilterGroup({
  title,
  configs,
  options,
  filters,
  onChange,
}: {
  title: string;
  configs: FacetConfig[];
  options: DimensionOption[];
  filters: RevenueFilters;
  onChange: (key: FilterKey, values: string[]) => void;
}) {
  return (
    <section className="rounded-lg border bg-accent/55 p-3">
      <h2 className="mb-3 text-sm font-medium text-accent-foreground">{title}</h2>
      <div
        className={
          configs.length === 3 ? "grid gap-3 lg:grid-cols-3" : "grid gap-3 lg:grid-cols-[1fr_1.3fr]"
        }
      >
        {configs.map((config) => (
          <MultiSelectFilter
            key={config.key}
            label={config.label}
            options={getFacetOptions(config, options, filters)}
            values={filters[config.key] ?? []}
            onChange={(values) => onChange(config.key, values)}
            className="h-12 w-full bg-white px-4 text-base shadow-sm"
          />
        ))}
      </div>
    </section>
  );
}

function ReportTableSkeleton({ monthCount }: { monthCount: number }) {
  return (
    <div className="space-y-2 rounded-xl border bg-white p-4">
      <Skeleton className="h-9 w-full" />
      {Array.from({ length: 8 }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
      <span className="sr-only">กำลังโหลดรายงาน</span>
      <span className="sr-only">จำนวนเดือน {monthCount}</span>
    </div>
  );
}

function ReportScopeSummary({
  year,
  month,
  filters,
  report,
}: {
  year: number;
  month: number;
  filters: RevenueFilters;
  report: RevenueMatrixReport | null;
}) {
  const activeFilters = getReportFilterDetails(filters).filter(
    (detail) => detail.values.length > 0
  );
  const selectedValueCount = activeFilters.reduce((sum, detail) => sum + detail.values.length, 0);

  return (
    <section
      className="space-y-4 rounded-xl border border-primary/25 bg-card p-4 shadow-sm"
      aria-label="ขอบเขตข้อมูลรายงาน"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <CalendarRangeIcon className="size-5" />
          </span>
          <div>
            <h2 className="font-heading text-base font-semibold">ข้อมูลที่กำลังแสดง</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              รายได้รายเดือนแยกตามส่วนงาน ตั้งแต่มกราคมถึงเดือนที่เลือก พร้อมยอดสะสมในช่วงเดียวกัน
            </p>
          </div>
        </div>
        <ReportExportButton report={report} filters={filters} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-muted/45 p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CalendarRangeIcon className="size-3.5" />
            ช่วงข้อมูล
          </p>
          <p className="mt-1.5 text-sm font-semibold">{formatReportPeriodRange(year, month)}</p>
        </div>
        <div className="rounded-lg border bg-muted/45 p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Rows3Icon className="size-3.5" />
            รูปแบบรายงาน
          </p>
          <p className="mt-1.5 text-sm font-semibold">
            {report ? `${report.rows.length.toLocaleString("th-TH")} ส่วนงาน` : "กำลังคำนวณ"} ·
            รายเดือน
          </p>
        </div>
        <div className="rounded-lg border bg-muted/45 p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <ListFilterIcon className="size-3.5" />
            ขอบเขตตัวกรอง
          </p>
          <p className="mt-1.5 text-sm font-semibold">
            {activeFilters.length
              ? `${activeFilters.length} มิติ · ${selectedValueCount.toLocaleString("th-TH")} ค่า`
              : "ทุกข้อมูล (ไม่จำกัดตัวกรอง)"}
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-dashed bg-background/70 p-3">
        <p className="text-xs font-semibold text-muted-foreground">ค่าตัวกรองที่ใช้กับตารางนี้</p>
        {activeFilters.length ? (
          <div className="mt-3 space-y-3">
            {activeFilters.map((detail) => (
              <div key={detail.key} className="grid gap-2 sm:grid-cols-[8rem_1fr]">
                <span className="text-sm font-medium">{detail.label}</span>
                <div className="flex flex-wrap gap-1.5">
                  {detail.values.map((value) => (
                    <Badge key={value} variant="outline" className="max-w-full whitespace-normal">
                      {value}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              ตัวกรองที่ไม่ได้ระบุค่า หมายถึงเลือกทั้งหมดในมิตินั้น
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            แสดงทุกกลุ่มธุรกิจ ทุกกลุ่มบริการ ทุกรายบริการ ทุกฝ่าย และทุกส่วนงาน
          </p>
        )}
      </div>

      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
        ไฟล์ Excel จะใช้ช่วงเวลา ค่าตัวกรอง แถวข้อมูล และยอดรวมเดียวกับตารางด้านล่าง
      </p>
    </section>
  );
}

export function RevenueMatrixReport({
  availableYears,
  initialYear,
  initialMonth,
}: {
  availableYears: AvailableYear[];
  initialYear: number;
  initialMonth: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { year, month, endMonth } = resolveReportingPeriodFromSearch(
    availableYears,
    searchParams,
    initialYear,
    initialMonth
  );
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const tableScrollerRef = useRef<HTMLDivElement>(null);
  const [horizontalScroll, setHorizontalScroll] = useState(initialHorizontalScrollState);

  const dimensions = useQuery({
    queryKey: ["dimensions", year],
    queryFn: () => fetchDimensionOptions(year),
    staleTime: 5 * 60_000,
  });
  const report = useQuery({
    queryKey: ["revenue-matrix-report", year, month, JSON.stringify(filters)],
    queryFn: ({ signal }) => fetchRevenueMatrixReport({ year, month, filters, signal }),
  });

  const syncHorizontalScrollState = useCallback(() => {
    const scroller = tableScrollerRef.current;
    if (!scroller) return;

    const maxScrollLeft = scroller.scrollWidth - scroller.clientWidth;
    const nextState = {
      isOverflowing: maxScrollLeft > 1,
      canScrollLeft: scroller.scrollLeft > 1,
      canScrollRight: scroller.scrollLeft < maxScrollLeft - 1,
    };

    setHorizontalScroll((current) =>
      current.isOverflowing === nextState.isOverflowing &&
      current.canScrollLeft === nextState.canScrollLeft &&
      current.canScrollRight === nextState.canScrollRight
        ? current
        : nextState
    );
  }, []);

  useEffect(() => {
    const scroller = tableScrollerRef.current;
    if (!scroller) return;

    const animationFrame = requestAnimationFrame(syncHorizontalScrollState);
    const resizeObserver = new ResizeObserver(syncHorizontalScrollState);
    resizeObserver.observe(scroller);
    scroller.addEventListener("scroll", syncHorizontalScrollState, { passive: true });

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      scroller.removeEventListener("scroll", syncHorizontalScrollState);
    };
  }, [report.data?.months.length, syncHorizontalScrollState]);

  function scrollTable(direction: -1 | 1) {
    const scroller = tableScrollerRef.current;
    if (!scroller) return;
    scroller.scrollBy({
      left: direction * Math.max(scroller.clientWidth * 0.7, 240),
      behavior: "smooth",
    });
  }

  function replace(mutator: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutator(params);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function updateFilter(key: FilterKey, values: string[]) {
    replace((params) => {
      writeFilter(params, key, values);
      for (const downstream of downstreamFilters[key] ?? []) {
        params.delete(filterParamMap[downstream]);
      }
    });
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1680px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            รายงานรายได้รายเดือน
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            เปรียบเทียบรายได้แยกตามส่วนงาน พร้อมยอดสะสมถึงเดือนที่เลือก
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            ปี พ.ศ.
            <NativeSelect
              value={String(year)}
              onChange={(event) =>
                replace((params) => {
                  const nextYear = Number(event.target.value);
                  params.set("year", String(nextYear));
                  params.set("month", String(getReportEndMonth(availableYears, nextYear)));
                  for (const parameter of Object.values(filterParamMap)) params.delete(parameter);
                })
              }
            >
              {availableYears.map((item) => (
                <NativeSelectOption key={item.report_year} value={item.report_year}>
                  {formatBuddhistYear(item.report_year)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            ถึงเดือน
            <NativeSelect
              value={String(month)}
              onChange={(event) => replace((params) => params.set("month", event.target.value))}
            >
              {Array.from({ length: endMonth }, (_, index) => index + 1).map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {formatThaiMonthName(year, value)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <Button
            variant="outline"
            onClick={() => router.replace(`${pathname}?year=${year}&month=${month}`)}
          >
            <EraserIcon data-icon="inline-start" />
            ล้างตัวกรอง
          </Button>
        </div>
      </div>

      <div className="min-w-0 space-y-4 rounded-xl border bg-muted/70 p-4 sm:p-5">
        <ReportFilterGroup
          title="ตั้งค่าบริการ"
          configs={serviceFacets}
          options={dimensions.data ?? []}
          filters={filters}
          onChange={updateFilter}
        />
        <ReportFilterGroup
          title="ตั้งค่าพื้นที่"
          configs={areaFacets}
          options={dimensions.data ?? []}
          filters={filters}
          onChange={updateFilter}
        />

        <ReportScopeSummary
          year={year}
          month={month}
          filters={filters}
          report={report.data ?? null}
        />

        {dimensions.isError ? (
          <Alert variant="destructive">
            <AlertTitle>โหลดตัวเลือกไม่สำเร็จ</AlertTitle>
            <AlertDescription>{dimensions.error.message}</AlertDescription>
          </Alert>
        ) : null}
        {report.isError ? (
          <Alert variant="destructive">
            <AlertTitle>โหลดรายงานไม่สำเร็จ</AlertTitle>
            <AlertDescription>{report.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {report.isPending ? (
          <ReportTableSkeleton monthCount={month} />
        ) : report.data ? (
          <div className="min-w-0 max-w-full overflow-hidden rounded-xl border bg-card shadow-sm">
            {horizontalScroll.isOverflowing ? (
              <div className="flex items-center justify-between gap-3 border-b border-primary/30 bg-primary/10 px-3 py-2 text-xs font-medium text-foreground">
                <span className="flex items-center gap-1.5">
                  <ChevronLeftIcon className="size-4" />
                  เลื่อนแนวนอนเพื่อดูรายได้แต่ละเดือนให้ครบ
                  <ChevronRightIcon className="size-4" />
                </span>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="เลื่อนตารางไปทางซ้าย"
                    disabled={!horizontalScroll.canScrollLeft}
                    onClick={() => scrollTable(-1)}
                  >
                    <ChevronLeftIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="เลื่อนตารางไปทางขวา"
                    disabled={!horizontalScroll.canScrollRight}
                    onClick={() => scrollTable(1)}
                  >
                    <ChevronRightIcon />
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="relative">
              <div
                ref={tableScrollerRef}
                className="w-full max-w-full overflow-x-auto overscroll-x-contain"
              >
                <table
                  className="w-full table-fixed border-collapse text-sm tabular-nums"
                  style={{ minWidth: `${240 + report.data.months.length * 128 + 160}px` }}
                >
                  <colgroup>
                    <col className="w-60" />
                    {report.data.months.map((period) => (
                      <col key={period} className="w-32" />
                    ))}
                    <col className="w-40" />
                  </colgroup>
                  <thead>
                    <tr className="bg-primary text-primary-foreground">
                      <th className="bg-primary px-3 py-2 lg:sticky lg:left-0 lg:z-20" />
                      <th
                        colSpan={report.data.months.length + 1}
                        className="px-3 py-2 text-right text-base font-semibold"
                      >
                        YearMonth / Revenue
                      </th>
                    </tr>
                    <tr className="border-b bg-white">
                      <th className="border-r border-border bg-white px-3 py-2 text-left font-semibold lg:sticky lg:left-0 lg:z-20">
                        ส่วนงาน
                      </th>
                      {report.data.months.map((period) => (
                        <th
                          key={period}
                          className="border-r border-border px-2 py-2 text-right font-semibold whitespace-nowrap"
                        >
                          {period}
                        </th>
                      ))}
                      <th className="border-l-2 border-primary/60 bg-primary/10 px-2 py-2 text-right font-bold lg:sticky lg:right-0 lg:z-20">
                        รายได้สะสม
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.rows.map((row, index) => (
                      <tr
                        key={row.sectionName}
                        className={index % 2 === 0 ? "bg-muted/60" : "bg-card"}
                      >
                        <td
                          className={`border-r border-border px-3 py-2 font-medium whitespace-normal lg:sticky lg:left-0 lg:z-10 ${
                            index % 2 === 0 ? "bg-muted/60" : "bg-card"
                          }`}
                        >
                          {row.sectionName}
                        </td>
                        {report.data.months.map((period) => (
                          <td
                            key={period}
                            className="border-r border-border px-2 py-2 text-right whitespace-nowrap"
                          >
                            {formatMoney(row.monthlyRevenue[period] ?? "0")}
                          </td>
                        ))}
                        <td
                          className={`border-l-2 border-primary/60 px-2 py-2 text-right font-bold whitespace-nowrap lg:sticky lg:right-0 lg:z-10 ${
                            index % 2 === 0 ? "bg-primary/15" : "bg-primary/10"
                          }`}
                        >
                          {formatMoney(row.ytdRevenue)}
                        </td>
                      </tr>
                    ))}
                    {report.data.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={report.data.months.length + 2}
                          className="px-4 py-12 text-center text-muted-foreground"
                        >
                          ไม่พบข้อมูลตามตัวกรองที่เลือก
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 bg-white font-bold">
                      <td className="border-r border-border bg-white px-3 py-2 lg:sticky lg:left-0 lg:z-20">
                        รายได้สะสม
                      </td>
                      {report.data.months.map((period) => (
                        <td
                          key={period}
                          className="border-r border-border px-2 py-2 text-right whitespace-nowrap"
                        >
                          {formatMoney(report.data.totals.monthlyRevenue[period] ?? "0")}
                        </td>
                      ))}
                      <td className="border-l-2 border-primary/60 bg-primary/10 px-2 py-2 text-right whitespace-nowrap lg:sticky lg:right-0 lg:z-20">
                        {formatMoney(report.data.totals.ytdRevenue)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {horizontalScroll.canScrollLeft ? (
                <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-8 bg-gradient-to-r from-foreground/15 to-transparent" />
              ) : null}
              {horizontalScroll.canScrollRight ? (
                <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-8 bg-gradient-to-l from-foreground/15 to-transparent" />
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
