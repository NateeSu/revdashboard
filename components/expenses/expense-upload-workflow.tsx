"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  LoaderCircleIcon,
  SaveIcon,
  SendIcon,
  UploadCloudIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { validateSelectedFile } from "@/components/upload/upload-dropzone";
import { parseExpensePair } from "@/lib/expenses/parser";
import {
  DuplicateExpenseImportError,
  persistExpenseImport,
  publishExpenseImport,
} from "@/lib/expenses/persistence";
import type { ExpensePairResult } from "@/lib/expenses/types";
import { formatMoney } from "@/lib/revenue/formatters";

const maxUploadMb = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? 10);

function FilePicker({
  label,
  file,
  disabled,
  onFile,
}: {
  label: string;
  file: File | null;
  disabled: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => input.current?.click()}
      className="flex min-h-48 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/20 p-6 text-center transition-colors hover:border-primary hover:bg-accent disabled:opacity-50"
    >
      <span className="grid size-12 place-items-center rounded-xl bg-accent text-primary">
        {file ? <CheckCircle2Icon /> : <UploadCloudIcon />}
      </span>
      <span className="font-heading font-semibold">{label}</span>
      <span className="max-w-full truncate text-sm text-muted-foreground">
        {file?.name ?? "เลือกไฟล์ Excel .xlsx"}
      </span>
      {file ? (
        <Badge variant="success">พร้อมวิเคราะห์ · {(file.size / 1024).toFixed(1)} KB</Badge>
      ) : null}
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => {
          const selected = event.target.files?.[0];
          if (selected) onFile(selected);
          event.currentTarget.value = "";
        }}
      />
    </button>
  );
}

export function ExpenseUploadWorkflow() {
  const [op1File, setOp1File] = useState<File | null>(null);
  const [op2File, setOp2File] = useState<File | null>(null);
  const [result, setResult] = useState<ExpensePairResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"analyzing" | "saving" | "publishing" | null>(null);
  const [progress, setProgress] = useState({ processed: 0, total: 0 });
  const [batchId, setBatchId] = useState<string | null>(null);
  const files = useMemo(
    () => [op1File, op2File].filter((file): file is File => file !== null),
    [op1File, op2File]
  );

  function selectFile(file: File, setter: (file: File) => void) {
    const issue = validateSelectedFile(file, maxUploadMb);
    if (issue) return toast.error(issue);
    setter(file);
    setResult(null);
    setBatchId(null);
    setError(null);
  }

  async function analyze() {
    if (!op1File || !op2File) return;
    setBusy("analyzing");
    setError(null);
    try {
      const parsed = await parseExpensePair(
        await Promise.all(
          files.map(async (file) => ({ filename: file.name, data: await file.arrayBuffer() }))
        )
      );
      setResult(parsed);
      if (parsed.valid) toast.success("ตรวจสอบไฟล์รายจ่ายทั้งสองฝ่ายเรียบร้อย");
      else setError("พบข้อผิดพลาดในไฟล์ กรุณาตรวจสอบรายละเอียดก่อนบันทึก");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "วิเคราะห์ไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!result || !result.valid) return;
    setBusy("saving");
    setError(null);
    try {
      const id = await persistExpenseImport(files, result, (processed, total) =>
        setProgress({ processed, total })
      );
      setBatchId(id);
      toast.success("บันทึกชุดข้อมูลรายจ่ายแล้ว");
    } catch (caught) {
      if (caught instanceof DuplicateExpenseImportError) setBatchId(caught.batchId);
      setError(caught instanceof Error ? caught.message : "บันทึกข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (!batchId) return;
    setBusy("publishing");
    setError(null);
    try {
      await publishExpenseImport(batchId);
      toast.success("เผยแพร่ข้อมูลรายจ่ายเป็นชุดที่ใช้งานแล้ว");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "เผยแพร่ข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-bold">นำเข้าไฟล์รายจ่ายประจำเดือน</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          เลือกไฟล์ อป.1 และ อป.2 ที่เป็นเดือนเดียวกัน ระบบจะตรวจยอดรายเดือน ยอดสะสม
          และศูนย์ต้นทุนก่อนบันทึก
        </p>
      </div>

      <Alert>
        <FileSpreadsheetIcon />
        <AlertTitle>ต้องใช้ไฟล์ครบ 2 ฝ่าย</AlertTitle>
        <AlertDescription>
          ไฟล์หนึ่งสำหรับฝ่าย อป.1 และส่วนงานในสังกัด อีกไฟล์สำหรับฝ่าย อป.2 และส่วนงานในสังกัด
          ชื่อไฟล์สลับลำดับได้เพราะระบบตรวจจากเนื้อหา
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        <FilePicker
          label="ไฟล์ค่าใช้จ่ายฝ่าย อป.1"
          file={op1File}
          disabled={Boolean(busy || batchId)}
          onFile={(file) => selectFile(file, setOp1File)}
        />
        <FilePicker
          label="ไฟล์ค่าใช้จ่ายฝ่าย อป.2"
          file={op2File}
          disabled={Boolean(busy || batchId)}
          onFile={(file) => selectFile(file, setOp2File)}
        />
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={Boolean(busy)}
          onClick={() => {
            setOp1File(null);
            setOp2File(null);
            setResult(null);
            setBatchId(null);
            setError(null);
          }}
        >
          เริ่มใหม่
        </Button>
        {!result ? (
          <Button type="button" disabled={files.length !== 2 || Boolean(busy)} onClick={analyze}>
            {busy === "analyzing" ? (
              <LoaderCircleIcon className="animate-spin" />
            ) : (
              <FileSpreadsheetIcon />
            )}
            วิเคราะห์ไฟล์
          </Button>
        ) : null}
        {result && !batchId ? (
          <Button type="button" disabled={!result.valid || Boolean(busy)} onClick={save}>
            {busy === "saving" ? <LoaderCircleIcon className="animate-spin" /> : <SaveIcon />}
            บันทึกข้อมูล
          </Button>
        ) : null}
        {batchId ? (
          <Button type="button" disabled={Boolean(busy)} onClick={publish}>
            {busy === "publishing" ? <LoaderCircleIcon className="animate-spin" /> : <SendIcon />}
            เผยแพร่เป็นชุดที่ใช้งาน
          </Button>
        ) : null}
      </div>

      {busy === "saving" && progress.total ? (
        <Progress value={(progress.processed / progress.total) * 100}>
          <ProgressLabel>กำลังบันทึกแถวรายจ่าย</ProgressLabel>
          <ProgressValue>
            {() =>
              `${progress.processed.toLocaleString("th-TH")} / ${progress.total.toLocaleString("th-TH")}`
            }
          </ProgressValue>
        </Progress>
      ) : null}
      {error ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>ดำเนินการไม่สำเร็จ</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {result ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card size="sm">
              <CardHeader>
                <CardTitle>งวดข้อมูล</CardTitle>
                <CardDescription>ปี / เดือนล่าสุด</CardDescription>
              </CardHeader>
              <CardContent className="font-mono text-xl font-bold">
                {result.reportYear + 543} / {result.reportEndMonth.slice(4, 6)}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardTitle>จำนวนแถว</CardTitle>
                <CardDescription>รายการที่สร้างสำหรับฐานข้อมูล</CardDescription>
              </CardHeader>
              <CardContent className="font-mono text-xl font-bold">
                {result.generatedExpenseRowCount.toLocaleString("th-TH")}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardTitle>รายจ่ายเดือนล่าสุด</CardTitle>
                <CardDescription>รวม อป.1 และ อป.2</CardDescription>
              </CardHeader>
              <CardContent className="font-mono text-xl font-bold">
                {formatMoney(result.currentMonthExpense)}
              </CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardTitle>รายจ่ายสะสม</CardTitle>
                <CardDescription>รวมถึงเดือนล่าสุด</CardDescription>
              </CardHeader>
              <CardContent className="font-mono text-xl font-bold">
                {formatMoney(result.ytdExpense)}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>ผลตรวจสอบไฟล์</CardTitle>
              <CardDescription>ยอดรายเดือนแยกฝ่ายและยอดรวมที่ระบบจะนำเข้า</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>เดือน</TableHead>
                    <TableHead className="text-right">อป.1</TableHead>
                    <TableHead className="text-right">อป.2</TableHead>
                    <TableHead className="text-right">รวม</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.monthlyTotals.map((item) => (
                    <TableRow key={item.period}>
                      <TableCell>{item.period}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatMoney(item.op1Expense)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatMoney(item.op2Expense)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatMoney(item.expense)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {result.issues.length ? (
            <Card>
              <CardHeader>
                <CardTitle>ข้อสังเกตจากการตรวจสอบ</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  {result.issues.slice(0, 30).map((issue, index) => (
                    <li key={`${issue.code}-${index}`} className="flex gap-2">
                      <Badge
                        variant={
                          issue.severity === "error"
                            ? "destructive"
                            : issue.severity === "warning"
                              ? "warning"
                              : "outline"
                        }
                      >
                        {issue.severity}
                      </Badge>
                      <span>{issue.message}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
