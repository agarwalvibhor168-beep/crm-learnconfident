// Optional API-level regression test. Needs: local Postgres with migrations+seed, PostgREST on :3100 (see README "Verification"). Not part of `npm test`.
import http from "node:http";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const SECRET = "super-secret-jwt-token-with-at-least-32-characters-long";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub) => { const h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub, exp: Math.floor(Date.now() / 1000) + 3600 }); return `${h}.${p}.${crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url")}`; };

http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const headers = { ...req.headers }; delete headers.host; delete headers["content-length"]; delete headers.connection;
  const r = await fetch("http://localhost:3100" + req.url.replace("/rest/v1", ""), { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) });
  const out = Object.fromEntries([...r.headers].filter(([k]) => !["content-encoding", "transfer-encoding", "content-length"].includes(k)));
  res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(3101);

const U = (n) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
const ROLE = { su: U(1), sm: U(3), s1: U(4), s2: U(5), mm: U(6), me: U(7), pm: U(8), cc: U(9), fin: U(10) };
const as = (u) => createClient("http://localhost:3101", "anon", { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt(ROLE[u])}` } } });

let fails = 0, passes = 0;
const check = (name, cond, extra = "") => { if (cond) passes++; else { fails++; console.log("FAIL", name, extra); } };
const noErr = (name, r) => check(name, !r.error, r.error?.message);

for (const u of Object.keys(ROLE)) {
  const sb = as(u);
  for (const f of ["dashboard_stats", "lead_source_performance", "employee_performance"]) noErr(`${u} rpc ${f}`, await sb.rpc(f));
  noErr(`${u} rpc report_data`, await sb.rpc("report_data", { p_from: "2000-01-01", p_to: "2100-01-01" }));
  noErr(`${u} profiles`, await sb.from("profiles").select("id, full_name, role").eq("is_active", true));
}

// ---- page queries as admin
const sb = as("su");
const day = new Date().toISOString().slice(0, 10);
let r = await sb.from("lead_details").select("id, lead_code, full_name, email, phone, city, college_or_company, service, source, assigned_to_name, status, priority, next_follow_up_at, last_contacted_at, created_at", { count: "exact" })
  .or("full_name.ilike.%an%,email.ilike.%an%,phone.ilike.%an%,lead_code.ilike.%an%,college_or_company.ilike.%an%").eq("status", "new").order("created_at", { ascending: false, nullsFirst: false }).range(0, 24);
noErr("leads list search+filter+sort+page", r); check("leads count returned", typeof r.count === "number");
noErr("dashboard followups", await sb.from("lead_details").select("id, lead_code, full_name, status, next_follow_up_at, assigned_to_name").not("status", "in", "(converted,lost)").lt("next_follow_up_at", day + "T23:59:59+05:30").order("next_follow_up_at").limit(8));
noErr("overdue filter", await sb.from("lead_details").select("id").lt("next_follow_up_at", new Date().toISOString()).not("status", "in", "(converted,lost)"));
const { data: anyLead } = await sb.from("lead_details").select("*").eq("status", "converted").limit(1).single();
check("have a converted lead", !!anyLead);
const id = anyLead.id;
noErr("lead activities", await sb.from("activities").select("id, activity_type, subject, body, outcome, performed_by, occurred_at").eq("lead_id", id).order("occurred_at", { ascending: false }).limit(100));
noErr("lead tasks", await sb.from("tasks").select("id, title, due_at, status, assigned_to").eq("lead_id", id).order("due_at"));
noErr("lead consultations", await sb.from("consultations").select("id, scheduled_at, status, duration_minutes, consultant_id, meeting_url, outcome_notes").eq("lead_id", id));
r = await sb.from("enrollment_summary").select("*").eq("lead_id", id); noErr("enrollment_summary", r); check("enrollment_summary has row w/ paid", r.data?.length === 1 && Number(r.data[0].paid) > 0);
noErr("lead_assignments", await sb.from("lead_assignments").select("id, assigned_to, assigned_by, assigned_at").eq("lead_id", id));
noErr("consents", await sb.from("communication_consents").select("channel, status, recorded_at").eq("contact_id", anyLead.contact_id));
noErr("deals+org embed", await sb.from("deals").select("id, title, stage, value, deal_type, organization_id, owner_id, organizations(name)").limit(10));
r = await sb.from("deals").select("*, organizations(id, name, org_type, city)").limit(1).single(); noErr("deal detail embed", r);
noErr("consultations embed", await sb.from("consultations").select("id, lead_id, consultant_id, scheduled_at, duration_minutes, status, meeting_url, outcome_notes, leads(lead_code, contacts(full_name, phone))").order("scheduled_at").limit(50));
r = await sb.from("payments").select("id, amount, status, method, reference, due_date, paid_at, enrollment_id, enrollments(lead_id, services(name), leads(lead_code, contacts(full_name)))").limit(50);
noErr("payments embed", r); check("payments embed resolves name", !!r.data?.[0]?.enrollments?.leads?.contacts?.full_name);
noErr("enrollments with balance", await sb.from("enrollment_summary").select("id, lead_code, full_name, service, balance").gt("balance", 0).limit(50));
noErr("students list", await sb.from("enrollment_summary").select("*").or("full_name.ilike.%a%,email.ilike.%a%,phone.ilike.%a%,lead_code.ilike.%a%").limit(50));
noErr("webinars", await sb.from("webinars").select("*").order("scheduled_at", { ascending: false }));
noErr("webinar regs embed", await sb.from("webinar_registrations").select("id, status, registered_at, lead_id, contacts(full_name, email, phone)"));
noErr("campaign_stats", await sb.from("campaign_stats").select("*"));
noErr("outbox embed+alias", await sb.from("message_outbox").select("id, channel, template, status, scheduled_at:scheduled_for, contacts(full_name)").limit(30));
noErr("orgs list", await sb.from("organizations").select("id, name, city, state, website, created_at").eq("org_type", "college").or("name.ilike.%a%,city.ilike.%a%").order("name"));
noErr("import_jobs", await sb.from("import_jobs").select("id, file_name, status, total_rows").order("created_at", { ascending: false }));
noErr("notifications count", await sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", ROLE.su).is("read_at", null));
noErr("tasks list", await sb.from("tasks").select("id, title, due_at, status, priority, assigned_to, lead_id, deal_id").eq("assigned_to", ROLE.su).eq("status", "open").order("due_at", { ascending: true, nullsFirst: false }).limit(300));
noErr("app_settings", await sb.from("app_settings").select("value").eq("key", "auto_assign_enabled").maybeSingle());
noErr("lookups", await Promise.all([sb.from("services").select("id, name, price").eq("is_active", true), sb.from("lead_sources").select("id, name"), sb.from("campaigns").select("id, name")]).then((x) => x.find((y) => y.error) ?? { error: null }));
noErr("employee leads by status", await sb.from("leads").select("status").eq("assigned_to", ROLE.s1));

// ---- mutations through the real API
const mgr = as("sm"), s1 = as("s1"), s2 = as("s2"), fin = as("fin"), pm = as("pm"), me = as("me");
let ing = await me.rpc("ingest_leads", { p_rows: [{ full_name: "API Test", email: "api.test@example.test", phone: "9811122233", source: "Instagram", category: "student", consent: "yes", graduation_year: "2026" }] });
noErr("ingest via API (marketing exec)", ing); check("ingest created", ing.data?.created === 1, JSON.stringify(ing.data));
ing = await me.rpc("ingest_leads", { p_rows: [{ full_name: "API Test 2", phone: "+91 98111-22233" }] }); check("ingest duplicate detected", ing.data?.duplicates === 1);
r = await me.rpc("check_duplicates", { p_rows: [{ email: "API.TEST@example.test" }] }); check("check_duplicates via API", r.data?.length === 1);
const newLead = (await sb.from("leads").select("id, lead_code").eq("created_by", ROLE.me).order("created_at", { ascending: false }).limit(1).single()).data;
check("new lead has code", /^LC-\d{6}$/.test(newLead.lead_code));

r = await mgr.from("leads").update({ assigned_to: ROLE.s1 }).in("id", [newLead.id]).select("id"); check("manager bulk assign", r.data?.length === 1, r.error?.message);
r = await s1.from("leads").update({ status: "qualified" }).eq("id", newLead.id).select("id"); check("exec moves own lead", r.data?.length === 1, r.error?.message);
r = await s1.from("leads").update({ assigned_to: ROLE.s2 }).eq("id", newLead.id).select("id"); check("exec reassign blocked", !!r.error && r.error.code === "42501", JSON.stringify(r));
r = await s2.from("leads").update({ status: "lost" }).eq("id", newLead.id).select("id"); check("other exec cannot update", !r.error && r.data.length === 0);
r = await s1.from("contacts").update({ city: "Pune" }).eq("id", (await s1.from("leads").select("contact_id").eq("id", newLead.id).single()).data.contact_id).select("id"); check("exec updates contact of own lead", r.data?.length === 1, r.error?.message);
r = await s1.from("activities").insert({ activity_type: "call", subject: "hello", lead_id: newLead.id, performed_by: ROLE.s1 }); noErr("exec logs activity", r);
r = await s1.from("tasks").insert({ title: "Call back", priority: "medium", assigned_to: ROLE.s1, lead_id: newLead.id, created_by: ROLE.s1, due_at: "2026-12-20T10:00:00+05:30" }); noErr("exec creates task", r);
const t = (await s1.from("tasks").select("id").eq("lead_id", newLead.id).single()).data;
r = await s1.from("tasks").update({ status: "done" }).eq("id", t.id).select("id, completed_at"); check("task done sets completed_at", !!r.data?.[0]?.completed_at, r.error?.message);
const svc = (await sb.from("services").select("id, price").limit(1).single()).data;
r = await s1.from("enrollments").insert({ lead_id: newLead.id, contact_id: (await s1.from("leads").select("contact_id").eq("id", newLead.id).single()).data.contact_id, service_id: svc.id, fee_agreed: 5000, created_by: ROLE.s1 }); noErr("exec enrolls", r);
const en = (await s1.from("enrollments").select("id").eq("lead_id", newLead.id).single()).data;
r = await s1.from("payments").insert({ enrollment_id: en.id, amount: 5000, status: "paid", paid_at: new Date().toISOString(), recorded_by: ROLE.s1 }); check("exec cannot record payment", !!r.error);
r = await fin.from("payments").insert({ enrollment_id: en.id, amount: 5000, status: "paid", paid_at: new Date().toISOString(), recorded_by: ROLE.fin }); noErr("finance records payment", r);
check("lead auto-converted after full payment", (await sb.from("leads").select("status").eq("id", newLead.id).single()).data.status === "converted");
r = await fin.from("leads").update({ priority: "low" }).eq("id", newLead.id).select("id"); check("finance cannot edit lead", !r.error && r.data.length === 0);
const deal = (await pm.from("deals").select("id").limit(1).single()).data;
r = await pm.from("deals").update({ stage: "negotiation" }).eq("id", deal.id).select("id"); check("partnership mgr moves deal", r.data?.length === 1, r.error?.message);
r = await s1.from("deals").update({ stage: "lost" }).eq("id", deal.id).select("id"); check("exec cannot move deal", (r.data ?? []).length === 0);
check("pm cannot read leads", ((await pm.from("lead_details").select("id")).data ?? []).length === 0);
r = await s1.from("profiles").update({ role: "super_admin" }).eq("id", ROLE.s1); check("self-promotion blocked", !!r.error);
r = await sb.rpc("run_automations"); noErr("admin runs automations", r);
r = await s1.rpc("run_automations"); check("exec cannot run automations", !!r.error);
r = await sb.from("audit_logs").select("table_name, action").limit(5); check("admin reads audit", (r.data ?? []).length > 0);
r = await s1.from("audit_logs").select("id").limit(5); check("exec audit empty", (r.data ?? []).length === 0);
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
