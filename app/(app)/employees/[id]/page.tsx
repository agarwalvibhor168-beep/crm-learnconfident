import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Stat } from "@/components/page-header";
import { Badge, Card, CardHeader, CardTitle, Empty } from "@/components/ui/primitives";
import { PieCard } from "@/components/charts";
import { fmtDateTime, fmtINR, humanize } from "@/lib/utils";

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireProfile();
  const sb = await createClient();
  const { data: emp } = await sb.from("profiles").select("id, full_name, email, role, is_active").eq("id", id).maybeSingle();
  if (!emp) notFound();
  const manager = ["super_admin", "business_admin", "sales_manager", "marketing_manager"].includes(me.role);
  if (!manager && me.id !== id) notFound();
  const [{ data: perf }, { data: leads }, { data: acts }, { data: tasks }] = await Promise.all([
    sb.rpc("employee_performance"),
    sb.from("leads").select("status").eq("assigned_to", id),
    sb.from("activities").select("id, activity_type, subject, lead_id, occurred_at").eq("performed_by", id).order("occurred_at", { ascending: false }).limit(20),
    sb.from("tasks").select("id, title, status, due_at").eq("assigned_to", id).order("due_at").limit(15),
  ]);
  const p = (perf ?? []).find((x: any) => x.user_id === id);
  const byStatus = Object.entries((leads ?? []).reduce((a: Record<string, number>, l: any) => ({ ...a, [l.status]: (a[l.status] ?? 0) + 1 }), {})).map(([name, value]) => ({ name: humanize(name), value: value as number }));
  return (
    <>
      <PageHeader title={emp.full_name} description={`${humanize(emp.role)} · ${emp.email}`} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Assigned leads" value={p?.assigned_leads ?? 0} /><Stat label="Converted" value={p?.converted ?? 0} tone="good" /><Stat label="Conversion" value={`${p?.conversion_rate ?? 0}%`} />
        <Stat label="Calls / contacts" value={p?.calls ?? 0} /><Stat label="Revenue" value={fmtINR(p?.revenue)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Lead pipeline</CardTitle></CardHeader><div className="p-3"><PieCard data={byStatus} height={220} /></div></Card>
        <Card><CardHeader><CardTitle>Tasks ({p?.tasks_completed ?? 0} done · {p?.tasks_pending ?? 0} pending)</CardTitle></CardHeader>
          {tasks?.length ? <ul className="divide-y divide-slate-100 text-sm">{tasks.map((t: any) => <li key={t.id} className="flex justify-between px-4 py-2"><span className={t.status === "done" ? "text-slate-400 line-through" : ""}>{t.title}</span><Badge value={t.status} /></li>)}</ul> : <Empty>No tasks.</Empty>}</Card>
        <Card><CardHeader><CardTitle>Recent activity</CardTitle></CardHeader>
          {acts?.length ? <ul className="divide-y divide-slate-100 text-sm">{acts.map((a: any) => <li key={a.id} className="px-4 py-2"><Badge value="scheduled" label={humanize(a.activity_type)} /> {a.lead_id ? <Link className="text-brand-700" href={`/leads/${a.lead_id}`}>{a.subject ?? "lead"}</Link> : a.subject}<div className="text-xs text-slate-400">{fmtDateTime(a.occurred_at)}</div></li>)}</ul> : <Empty>No activity.</Empty>}</Card>
      </div>
    </>
  );
}
