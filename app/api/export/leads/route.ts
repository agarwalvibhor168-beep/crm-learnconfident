import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { applyLeadFilters } from "@/lib/lead-query";
import { toCsv } from "@/lib/import";

const COLUMNS = ["lead_code", "full_name", "email", "phone", "city", "state", "college_or_company", "qualification", "graduation_year", "service", "source", "category", "assigned_to_name", "status", "priority", "last_contacted_at", "next_follow_up_at", "notes", "created_at"];
const HEADERS: Record<string, string> = { lead_code: "Lead ID", full_name: "Full name", email: "Email", phone: "Phone", city: "City", state: "State", college_or_company: "College / company", qualification: "Qualification", graduation_year: "Graduation year", service: "Interested course", source: "Lead source", category: "Category", assigned_to_name: "Assigned to", status: "Status", priority: "Priority", last_contacted_at: "Last contacted", next_follow_up_at: "Next follow-up", notes: "Notes", created_at: "Created" };

export async function GET(req: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { data: me } = await sb.from("profiles").select("is_active").eq("id", user.id).single();
  if (!me?.is_active) return new NextResponse("Forbidden", { status: 403 });

  const p = Object.fromEntries(req.nextUrl.searchParams.entries());
  const { data, error } = await applyLeadFilters(sb.from("lead_details").select(COLUMNS.join(",")), p, user.id).limit(20000);
  if (error) return new NextResponse(error.message, { status: 500 });
  const rows = (data ?? []).map((r: any) => Object.fromEntries(COLUMNS.map((c) => [HEADERS[c], r[c] ?? ""])));
  const stamp = new Date().toISOString().slice(0, 10);

  if (p.format === "xlsx") {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Leads");
    const cols = COLUMNS.map((c) => HEADERS[c]);
    ws.addRow(cols); ws.getRow(1).font = { bold: true };
    for (const r of rows) ws.addRow(cols.map((c) => { const v = String((r as any)[c]); return /^[=+\-@]/.test(v) ? "'" + v : (r as any)[c]; }));
    ws.columns.forEach((c) => { c.width = 20; });
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf as ArrayBuffer, { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="leads-${stamp}.xlsx"` } });
  }
  return new NextResponse("\uFEFF" + toCsv(rows as any, COLUMNS.map((c) => HEADERS[c])), { headers: {
    "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads-${stamp}.csv"` } });
}
