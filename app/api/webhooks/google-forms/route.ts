import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyMapping, guessMapping } from "@/lib/import";

/**
 * Google Forms / Apps Script → CRM. Authenticated with a shared secret header.
 * POST JSON: one object or an array of objects whose keys are the form question titles.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.GOOGLE_FORMS_WEBHOOK_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ error: "Webhook is not configured" }, { status: 503 });
  const given = req.headers.get("x-webhook-secret") ?? "";
  const a = Buffer.from(given), b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const items = (Array.isArray(body) ? body : [body]).filter((x) => x && typeof x === "object").slice(0, 100) as Record<string, unknown>[];
  if (!items.length) return NextResponse.json({ error: "No rows" }, { status: 400 });

  const rows = items.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v ?? "")])));
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const mapped = applyMapping(rows, guessMapping(headers)).map((r) => ({ ...r, source: r.source || "Google Form", consent_source: "google form" }));

  let admin;
  try { admin = createAdminClient(); } catch { return NextResponse.json({ error: "Server is missing SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 }); }
  const { data, error } = await admin.rpc("ingest_leads", { p_rows: mapped });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ created: data.created, duplicates: data.duplicates, errors: data.errors, results: data.results });
}
