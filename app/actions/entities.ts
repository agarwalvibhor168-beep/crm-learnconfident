"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { SCHEMAS, type EntityKey } from "@/lib/schemas";
import { requireProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";


const TABLES: Partial<Record<EntityKey, { table: string; by?: string }>> = {
  organization: { table: "organizations", by: "created_by" },
  contact: { table: "contacts", by: "created_by" },
  deal: { table: "deals", by: "created_by" },
  task: { table: "tasks", by: "created_by" },
  campaign: { table: "campaigns" },
  webinar: { table: "webinars" },
  consultation: { table: "consultations", by: "created_by" },
  enrollment: { table: "enrollments", by: "created_by" },
  payment: { table: "payments", by: "recorded_by" },
  service: { table: "services" },
  lead_source: { table: "lead_sources" },
  activity: { table: "activities", by: "performed_by" },
};

export async function saveEntity(entity: EntityKey, id: string | null, raw: Record<string, unknown>): Promise<ActionResult> {
  const me = await requireProfile();
  const schema = SCHEMAS[entity];
  if (!schema) return { error: "Unknown form" };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const v = parsed.data as Record<string, any>;
  const sb = await createClient();

  switch (entity) {
    case "lead_create": return createLead(v);
    case "lead_update": return updateLead(id!, v, raw);
    case "webinar_registration": return registerForWebinar(v);
    case "employee": return { error: "Use the Employees page" };
  }

  const cfg = TABLES[entity];
  if (!cfg) return { error: "Unsupported" };
  const row: Record<string, any> = { ...v };

  if (entity === "payment" && row.status === "paid" && !row.paid_at) row.paid_at = new Date().toISOString();
  if (entity === "enrollment") {
    const { data: lead } = await sb.from("leads").select("contact_id").eq("id", row.lead_id).single();
    if (!lead) return { error: "Lead not found or not accessible" };
    row.contact_id = lead.contact_id;
  }
  if (entity === "task" && !row.assigned_to) row.assigned_to = me.id;

  if (id) {
    delete row.lead_id; if (entity !== "consultation" && entity !== "payment" && entity !== "deal") delete row.deal_id;
    if (entity === "enrollment") { delete row.contact_id; }
    const { data, error } = await sb.from(cfg.table).update(row).eq("id", id).select("id");
    if (error) return { error: friendlyError(error) };
    if (!data?.length) return { error: "You don't have permission to edit this record." };
  } else {
    if (cfg.by) row[cfg.by] = me.id;
    const { error } = await sb.from(cfg.table).insert(row);
    if (error) return { error: friendlyError(error) };
  }
  revalidatePath("/", "layout");
  return {};
}

async function createLead(v: Record<string, any>): Promise<ActionResult> {
  const sb = await createClient();
  const row = { ...v, consent: v.consent ? "yes" : "no", graduation_year: v.graduation_year == null ? null : String(v.graduation_year) };
  const { data, error } = await sb.rpc("ingest_leads", { p_rows: [row] });
  if (error) return { error: friendlyError(error) };
  const res = data?.results?.[0];
  if (res?.status === "duplicate") return { error: `This person already exists (lead ${res.lead_code}). Open that lead instead of creating a new one.` };
  if (res?.status === "error") return { error: res.message };
  revalidatePath("/", "layout");
  return { message: `Lead ${res.lead_code} created` };
}

const CONTACT_KEYS = ["full_name", "email", "phone", "city", "state", "college_or_company", "qualification", "graduation_year"];
async function updateLead(id: string, v: Record<string, any>, raw: Record<string, unknown>): Promise<ActionResult> {
  const sb = await createClient();
  const contact: Record<string, any> = {}; const lead: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) (CONTACT_KEYS.includes(k) ? contact : lead)[k] = val;
  if (!("assigned_to" in raw)) delete lead.assigned_to;

  const { data: cur } = await sb.from("leads").select("contact_id").eq("id", id).single();
  if (!cur) return { error: "Lead not found or not accessible" };
  const { data, error } = await sb.from("leads").update(lead).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You don't have permission to edit this lead." };
  const { error: cErr } = await sb.from("contacts").update(contact).eq("id", cur.contact_id);
  if (cErr) return { error: friendlyError(cErr) };
  revalidatePath("/", "layout");
  return {};
}

async function registerForWebinar(v: Record<string, any>): Promise<ActionResult> {
  const sb = await createClient();
  const row = { full_name: v.full_name, email: v.email, phone: v.phone, source: "Webinar", category: "student", consent: v.consent ? "yes" : "no", consent_source: "webinar registration" };
  const { data, error } = await sb.rpc("ingest_leads", { p_rows: [row] });
  if (error) return { error: friendlyError(error) };
  const res = data?.results?.[0];
  if (res?.status === "error") return { error: res.message };
  const { error: rErr } = await sb.from("webinar_registrations").insert({ webinar_id: v.webinar_id, contact_id: res.contact_id, lead_id: res.lead_id });
  if (rErr) return { error: rErr.code === "23505" ? "Already registered for this webinar." : friendlyError(rErr) };
  revalidatePath("/", "layout");
  return { message: res.status === "duplicate" ? `Registered (existing lead ${res.lead_code})` : `Registered (new lead ${res.lead_code})` };
}
