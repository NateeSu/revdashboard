import type { Json } from "@/lib/supabase/database.types";
import type { ExpenseDepartment, ExpensePairResult } from "@/lib/expenses/types";
import { sanitizeFilename } from "@/lib/imports/persistence";
import { createClient } from "@/lib/supabase/client";

const CHUNK_SIZE = 500;
const MAX_RETRIES = 3;

export class DuplicateExpenseImportError extends Error {
  constructor(readonly batchId: string) {
    super("ไฟล์รายจ่ายชุดนี้เคยถูกนำเข้าแล้ว");
    this.name = "DuplicateExpenseImportError";
  }
}

function asJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

async function retry<T>(operation: () => Promise<T>): Promise<T> {
  let latestError: unknown;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      latestError = error;
      if (attempt < MAX_RETRIES - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
    }
  }
  throw latestError;
}

function fileForDepartment(
  files: readonly File[],
  result: ExpensePairResult,
  department: ExpenseDepartment
): File {
  const filename = result.files[department].filename;
  const file = files.find((item) => item.name === filename);
  if (!file) throw new Error(`ไม่พบไฟล์ ${department} สำหรับบันทึก`);
  return file;
}

export async function persistExpenseImport(
  files: readonly File[],
  result: ExpensePairResult,
  onProgress: (processed: number, total: number) => void
): Promise<string> {
  const supabase = createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) throw new Error("ไม่พบ session ผู้ใช้ กรุณาเข้าสู่ระบบใหม่");

  const { data: existing } = await supabase
    .from("expense_import_batches")
    .select("id,status")
    .eq("pair_hash", result.pairHash)
    .maybeSingle();
  if (existing?.status === "failed") {
    const { error: cleanupError } = await supabase.rpc("delete_unpublished_expense_import", {
      p_batch_id: existing.id,
    });
    if (cleanupError) throw new Error(cleanupError.message);
  } else if (existing) {
    throw new DuplicateExpenseImportError(existing.id);
  }

  const op1File = fileForDepartment(files, result, "อป.1");
  const op2File = fileForDepartment(files, result, "อป.2");
  const validationSummary = {
    valid: result.valid,
    reportYear: result.reportYear,
    reportEndMonth: result.reportEndMonth,
    generatedExpenseRowCount: result.generatedExpenseRowCount,
    blankExpenseCellCount: result.blankExpenseCellCount,
    negativeExpenseCellCount: result.negativeExpenseCellCount,
    negativeExpenseAmount: result.negativeExpenseAmount,
    currentMonthExpense: result.currentMonthExpense,
    ytdExpense: result.ytdExpense,
    categories: result.categories,
    files: result.files,
    issues: result.issues,
  };

  const { data: batch, error: batchError } = await supabase
    .from("expense_import_batches")
    .insert({
      owner_id: user.id,
      pair_hash: result.pairHash,
      op1_filename: op1File.name,
      op1_file_hash: result.files["อป.1"].fileHash,
      op1_file_size_bytes: op1File.size,
      op1_storage_path: null,
      op2_filename: op2File.name,
      op2_file_hash: result.files["อป.2"].fileHash,
      op2_file_size_bytes: op2File.size,
      op2_storage_path: null,
      report_year: result.reportYear,
      report_end_month: `${result.reportEndMonth.slice(0, 4)}-${result.reportEndMonth.slice(4, 6)}-01`,
      status: "uploading",
      generated_expense_row_count: result.generatedExpenseRowCount,
      blank_expense_cell_count: result.blankExpenseCellCount,
      negative_expense_cell_count: result.negativeExpenseCellCount,
      negative_expense_amount: result.negativeExpenseAmount,
      current_month_expense: result.currentMonthExpense,
      ytd_expense: result.ytdExpense,
      monthly_totals: asJson(result.monthlyTotals),
      validation_summary: asJson(validationSummary),
      failure_message: null,
    })
    .select("id")
    .single();
  if (batchError || !batch) {
    throw new Error(batchError?.message ?? "ไม่สามารถสร้างชุดนำเข้ารายจ่ายได้");
  }

  const basePath = `${user.id}/${result.reportYear}/${batch.id}/expense`;
  const op1Path = `${basePath}/${sanitizeFilename(op1File.name)}`;
  const op2Path = `${basePath}/${sanitizeFilename(op2File.name)}`;

  try {
    const [op1Upload, op2Upload] = await Promise.all([
      supabase.storage.from("source-files").upload(op1Path, op1File, {
        cacheControl: "3600",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        upsert: false,
      }),
      supabase.storage.from("source-files").upload(op2Path, op2File, {
        cacheControl: "3600",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        upsert: false,
      }),
    ]);
    if (op1Upload.error) throw op1Upload.error;
    if (op2Upload.error) throw op2Upload.error;

    const { error: pathError } = await supabase
      .from("expense_import_batches")
      .update({ op1_storage_path: op1Path, op2_storage_path: op2Path })
      .eq("id", batch.id);
    if (pathError) throw pathError;

    const rows = result.rows.map((row) => ({
      batch_id: batch.id,
      owner_id: user.id,
      source_department: row.sourceDepartment,
      source_sheet_name: row.sourceSheetName,
      source_row_number: row.sourceRowNumber,
      source_column_number: row.sourceColumnNumber,
      record_key: row.recordKey,
      period_month: row.periodMonth,
      cost_center: row.costCenter,
      section_name: row.sectionName,
      bucket_kind: row.bucketKind,
      account_category_code: row.accountCategoryCode,
      account_category_name: row.accountCategoryName,
      component_name: row.componentName,
      expense_amount: row.expenseAmount,
      source_is_blank: row.sourceIsBlank,
    }));

    for (let index = 0; index < rows.length; index += CHUNK_SIZE) {
      const chunk = rows.slice(index, index + CHUNK_SIZE);
      await retry(async () => {
        const { error } = await supabase.from("expense_import_rows").insert(chunk);
        if (error) throw error;
      });
      onProgress(Math.min(index + chunk.length, rows.length), rows.length);
    }

    const { count, error: countError } = await supabase
      .from("expense_import_rows")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batch.id);
    if (countError || count !== rows.length) {
      throw new Error(`จำนวนแถวรายจ่ายไม่ตรงกัน: คาด ${rows.length}, ได้ ${count ?? 0}`);
    }

    const { error: finalizeError } = await supabase
      .from("expense_import_batches")
      .update({ status: "validated", validated_at: new Date().toISOString() })
      .eq("id", batch.id);
    if (finalizeError) throw finalizeError;
    return batch.id;
  } catch (error) {
    const message = error instanceof Error ? error.message : "บันทึกข้อมูลรายจ่ายไม่สำเร็จ";
    await supabase
      .from("expense_import_batches")
      .update({ status: "failed", failure_message: message })
      .eq("id", batch.id);
    throw error;
  }
}

export async function publishExpenseImport(batchId: string) {
  const { data, error } = await createClient().rpc("publish_expense_import_batch", {
    p_batch_id: batchId,
  });
  if (error) throw new Error(error.message);
  return data;
}
