import Link from "next/link";
import { Download, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { applyLeadFilters, type LeadParams } from "@/lib/lead-query";
import { leadCreateFields } from "@/lib/forms";
import { opts, LEAD_STATUSES, PRIORITIES, CATEGORIES, LEAD_STATUS_LABEL, buttonLike } from "./helpers";
import { PageHeader } from "@/components/page-header";
import { Card, Button, Input, Select } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { LeadTable } from "@/components/bulk-leads";
import { canAccess } from "@/lib/rbac";

const PAGE = 25;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<LeadParams & { page?: string }> }) {
  const p = await searchParams;
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const page = Math.max(1, Number(p.page ?? 1) || 1);

  let q = sb.from("lead_details").select("id, lead_code, full_name, email, phone, city, college_or_company, service, source, assigned_to_name, status, priority, next_follow_up_at, last_contacted_at, created_at", { count: "exact" });
  q = applyLeadFilters(q, p, me.id).range((page - 1) * PAGE, page * PAGE - 1);
  const { data, count, error } = await q;

  const qs = (over: Record<string, string>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...p, ...over })) if (v) u.set(k, String(v));
    return u.toString();
  };
  const sortHref = Object.fromEntries(["lead_code", "full_name", "status", "priority", "next_follow_up_at", "last_contacted_at", "created_at"].map((k) => [
    k, `/leads?${qs({ sort: k, dir: p.sort === k && p.dir === "asc" ? "desc" : "asc", page: "1" })}`]));
  const exportQs = qs({ page: "" });
  const total = count ?? 0; const pages = Math.max(1, Math.ceil(total / PAGE));
  const canAssign = ["super_admin", "business_admin", "sales_manager"].includes(me.role);
  const canCreate = ["super_admin", "business_admin", "sales_manager", "sales_executive", "marketing_manager", "marketing_executive"].includes(me.role);

  return (
    <>
      <PageHeader title="Leads" description={`${total} lead${total === 1 ? "" : "s"}`} actions={<>
        <Link className={buttonLike("outline", "sm")} href={`/api/export/leads?format=csv&${exportQs}`}><Download className="h-3.5 w-3.5" /> CSV</Link>
        <Link className={buttonLike("outline", "sm")} href={`/api/export/leads?format=xlsx&${exportQs}`}><Download className="h-3.5 w-3.5" /> Excel</Link>
        {canCreate && canAccess(me.role, "leads") && <Link className={buttonLike("outline", "sm")} href="/leads/import"><Upload className="h-3.5 w-3.5" /> Import</Link>}
        {canCreate && <FormDialog entity="lead_create" title="New lead" trigger="+ New lead" fields={leadCreateFields(lk)} initial={{ category: "student", priority: "medium" }} wide />}
      </>} />
      <Card>
        <form className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-7" method="get">
          <Input name="q" defaultValue={p.q} placeholder="Search name, email, phone, ID…" className="lg:col-span-2" aria-label="Search" />
          <Select name="status" defaultValue={p.status ?? ""} aria-label="Status"><option value="">All statuses</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}</Select>
          <Select name="priority" defaultValue={p.priority ?? ""} aria-label="Priority"><option value="">All priorities</option>{opts(PRIORITIES).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
          <Select name="source" defaultValue={p.source ?? ""} aria-label="Source"><option value="">All sources</option>{lk.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select name="assigned" defaultValue={p.assigned ?? ""} aria-label="Assigned to">
            <option value="">Anyone</option><option value="me">Assigned to me</option><option value="unassigned">Unassigned</option>
            {lk.employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </Select>
          <div className="flex gap-2"><Button type="submit" size="md">Filter</Button><Link className={buttonLike("outline", "md")} href="/leads">Reset</Link></div>
          <Select name="category" defaultValue={p.category ?? ""} aria-label="Category" className="lg:col-span-2"><option value="">All categories</option>{opts(CATEGORIES).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
          <Select name="followup" defaultValue={p.followup ?? ""} aria-label="Follow-up" className="lg:col-span-2"><option value="">Any follow-up</option><option value="overdue">Overdue follow-ups</option></Select>
        </form>
        {error && <p role="alert" className="bg-red-50 p-3 text-sm text-red-700">{error.message}</p>}
        <LeadTable rows={(data ?? []) as any} employees={lk.employees} canAssign={canAssign} sortHref={sortHref} />
        <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-sm text-slate-500">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={buttonLike("outline", "sm")} href={`/leads?${qs({ page: String(page - 1) })}`}>Previous</Link>}
            {page < pages && <Link className={buttonLike("outline", "sm")} href={`/leads?${qs({ page: String(page + 1) })}`}>Next</Link>}
          </div>
        </div>
      </Card>
    </>
  );
}
