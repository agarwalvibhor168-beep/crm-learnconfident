"use server";

import Papa from "papaparse";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";

const MAX_ROWS = 5000;
const MAX_BYTES = 5 * 1024 * 1024;

export type ParsedFile = { error?: string; fileName?: string; headers?: string[]; rows?: Record<string, string>[]; truncated?: boolean };

export async function parseUpload(formData: FormData): Promise<ParsedFile> {
  await requireProfile();
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a CSV or Excel (.xlsx) file." };
  if (file.size > MAX_BYTES) return { error: "File is larger than 5 MB. Split it and import in parts." };
  const name = file.name.toLowerCase();
  let headers: string[] = []; let rows: Record<string, string>[] = [];

  try {
    if (name.endsWith(".csv") || name.endsWith(".txt")) {
      const text = (await file.text()).replace(/^\uFEFF/, "");
      const r = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
      headers = (r.meta.fields ?? []).filter(Boolean); rows = r.data;
    } else if (name.endsWith(".xlsx")) {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as any);
      const ws = wb.worksheets[0];
      if (!ws) return { error: "The workbook has no sheets." };
      const cellText = (v: any): string => {
        if (v == null) return "";
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        if (typeof v === "object") {
          if ("result" in v) return cellText(v.result);
          if ("text" in v) return String(v.text ?? "");
          if ("richText" in v) return v.richText.map((t: any) => t.text).join("");
          if ("hyperlink" in v) return String(v.text ?? v.hyperlink);
        }
        return String(v);
      };
      const head = ws.getRow(1);
      headers = []; head.eachCell({ includeEmpty: false }, (c, col) => { headers[col - 1] = cellText(c.value).trim(); });
      headers = headers.map((h, i) => h || `Column ${i + 1}`);
      ws.eachRow({ includeEmpty: false }, (row, n) => {
        if (n === 1) return;
        const o: Record<string, string> = {};
        headers.forEach((h, i) => { o[h] = cellText(row.getCell(i + 1).value).trim(); });
        if (Object.values(o).some(Boolean)) rows.push(o);
      });
    } else {
      return { error: "Unsupported file type. Use .csv or .xlsx (export Google Sheets as CSV or Excel)." };
    }
  } catch (e) {
    return { error: "Could not read the file: " + (e as Error).message };
  }
  if (!headers.length || !rows.length) return { error: "No data rows found. The first row must contain column headers." };
  const truncated = rows.length > MAX_ROWS;
  return { fileName: file.name, headers, rows: rows.slice(0, MAX_ROWS), truncated };
}

export async function findDuplicates(rows: Record<string, string>[]): Promise<{ error?: string; dups?: Record<string, string> }> {
  await requireProfile();
  const sb = await createClient();
  const dups: Record<string, string> = {};
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { data, error } = await sb.rpc("check_duplicates", { p_rows: chunk.map((r) => ({ email: r.email, phone: r.phone })) });
    if (error) return { error: friendlyError(error) };
    for (const d of data as { row: number; lead_code: string }[]) dups[chunk[d.row - 1]._row] = d.lead_code;
  }
  return { dups };
}

export type ImportSummary = {
  error?: string; jobId?: string; created?: number; duplicates?: number; errors?: number;
  issues?: { row: string; status: "duplicate" | "error"; detail: string }[];
};

export async function runImport(fileName: string, mapping: Record<string, string>, rows: Record<string, string>[]): Promise<ImportSummary> {
  const me = await requireProfile();
  if (!rows.length) return { error: "Nothing to import" };
  if (rows.length > MAX_ROWS) return { error: `At most ${MAX_ROWS} rows per import` };
  const sb = await createClient();
  const { data: job, error: jErr } = await sb.from("import_jobs")
    .insert({ file_name: fileName, target: "leads", total_rows: rows.length, column_mapping: mapping, created_by: me.id }).select("id").single();
  if (jErr || !job) return { error: jErr ? friendlyError(jErr) : "Could not start import" };

  const issues: NonNullable<ImportSummary["issues"]> = [];
  let created = 0, duplicates = 0, errors = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const { data, error } = await sb.rpc("ingest_leads", { p_rows: chunk, p_job: job.id });
    if (error) {
      await sb.from("import_jobs").update({ status: "failed" }).eq("id", job.id);
      return { error: `Import stopped after ${created} lead(s): ${friendlyError(error)}`, jobId: job.id, created, duplicates, errors, issues };
    }
    created += data.created; duplicates += data.duplicates; errors += data.errors;
    for (const r of data.results as any[]) {
      const rowLabel = chunk[r.row - 1]?._row ?? String(i + r.row + 1);
      if (r.status === "duplicate") issues.push({ row: rowLabel, status: "duplicate", detail: `Already exists as ${r.lead_code}` });
      if (r.status === "error") issues.push({ row: rowLabel, status: "error", detail: r.message });
    }
  }
  await sb.from("import_jobs").update({ status: "completed" }).eq("id", job.id);
  revalidatePath("/", "layout");
  return { jobId: job.id, created, duplicates, errors, issues };
}
