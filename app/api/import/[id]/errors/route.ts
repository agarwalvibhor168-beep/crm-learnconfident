import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/import";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { data, error } = await sb.from("import_errors").select("row_number, message, raw_row").eq("job_id", id).order("row_number");
  if (error) return new NextResponse(error.message, { status: 500 });
  const rows = (data ?? []).map((r: any) => ({ row: r.row_number, error: r.message, data: JSON.stringify(r.raw_row) }));
  return new NextResponse(toCsv(rows.length ? rows : [{ row: "", error: "", data: "" }], ["row", "error", "data"]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="import-${id}-errors.csv"` } });
}
