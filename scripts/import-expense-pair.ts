import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { parseExpensePair } from "../lib/expenses/parser";
import { sanitizeFilename } from "../lib/imports/persistence";
import type { Database, Json } from "../lib/supabase/database.types";

function requiredEnv(name: "NEXT_PUBLIC_SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY") {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

async function main() {
  const [op1Path, op2Path] = process.argv.slice(2).filter((arg) => arg !== "--publish");
  const publish = process.argv.includes("--publish");
  if (!op1Path || !op2Path) {
    throw new Error("Usage: import-expense-pair.ts <op1.xlsx> <op2.xlsx> [--publish]");
  }

  const client = createClient<Database>(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data: users, error: usersError } = await client.auth.admin.listUsers({ perPage: 100 });
  if (usersError) throw usersError;
  const owner = users.users.find((user) => user.app_metadata?.role !== "viewer");
  if (!owner) throw new Error("No owner user found");

  const filePaths = [op1Path, op2Path];
  const buffers = await Promise.all(filePaths.map((filePath) => readFile(filePath)));
  const result = await parseExpensePair(
    buffers.map((buffer, index) => ({
      filename: path.basename(filePaths[index]),
      data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
    }))
  );
  if (!result.valid) throw new Error("Expense pair validation failed");

  const { data: existing, error: existingError } = await client
    .from("expense_import_batches")
    .select("id,status")
    .eq("owner_id", owner.id)
    .eq("pair_hash", result.pairHash)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) {
    console.log(`Expense pair already exists: ${existing.id} (${existing.status})`);
    return;
  }

  const op1Name = result.files["อป.1"].filename;
  const op2Name = result.files["อป.2"].filename;
  const op1Index = filePaths.findIndex((filePath) => path.basename(filePath) === op1Name);
  const op2Index = filePaths.findIndex((filePath) => path.basename(filePath) === op2Name);
  const [op1Stat, op2Stat] = await Promise.all([
    stat(filePaths[op1Index]),
    stat(filePaths[op2Index]),
  ]);
  const summary = JSON.parse(
    JSON.stringify({
      valid: result.valid,
      reportYear: result.reportYear,
      reportEndMonth: result.reportEndMonth,
      categories: result.categories,
      files: result.files,
      issues: result.issues,
    })
  ) as Json;

  const { data: batch, error: batchError } = await client
    .from("expense_import_batches")
    .insert({
      owner_id: owner.id,
      pair_hash: result.pairHash,
      op1_filename: op1Name,
      op1_file_hash: result.files["อป.1"].fileHash,
      op1_file_size_bytes: op1Stat.size,
      op1_storage_path: null,
      op2_filename: op2Name,
      op2_file_hash: result.files["อป.2"].fileHash,
      op2_file_size_bytes: op2Stat.size,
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
      monthly_totals: JSON.parse(JSON.stringify(result.monthlyTotals)) as Json,
      validation_summary: summary,
      failure_message: null,
    })
    .select("id")
    .single();
  if (batchError) throw batchError;

  const basePath = `${owner.id}/${result.reportYear}/${batch.id}/expense`;
  const op1StoragePath = `${basePath}/${sanitizeFilename(op1Name)}`;
  const op2StoragePath = `${basePath}/${sanitizeFilename(op2Name)}`;
  const contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const [upload1, upload2] = await Promise.all([
    client.storage.from("source-files").upload(op1StoragePath, buffers[op1Index], { contentType }),
    client.storage.from("source-files").upload(op2StoragePath, buffers[op2Index], { contentType }),
  ]);
  if (upload1.error) throw upload1.error;
  if (upload2.error) throw upload2.error;

  const { error: pathError } = await client
    .from("expense_import_batches")
    .update({ op1_storage_path: op1StoragePath, op2_storage_path: op2StoragePath })
    .eq("id", batch.id);
  if (pathError) throw pathError;

  const rows = result.rows.map((row) => ({
    batch_id: batch.id,
    owner_id: owner.id,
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
  for (let index = 0; index < rows.length; index += 500) {
    const { error } = await client
      .from("expense_import_rows")
      .insert(rows.slice(index, index + 500));
    if (error) throw error;
  }

  const now = new Date().toISOString();
  const { error: validateError } = await client
    .from("expense_import_batches")
    .update({
      status: publish ? "published" : "validated",
      validated_at: now,
      published_at: publish ? now : null,
    })
    .eq("id", batch.id);
  if (validateError) throw validateError;
  if (publish) {
    const { error } = await client.from("active_expense_datasets").upsert({
      owner_id: owner.id,
      report_year: result.reportYear,
      active_batch_id: batch.id,
      updated_at: now,
    } as never);
    if (error) throw error;
  }

  console.log(`Imported ${rows.length} rows into ${batch.id}${publish ? " and published" : ""}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
