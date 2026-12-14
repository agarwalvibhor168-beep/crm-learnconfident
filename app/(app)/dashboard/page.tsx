import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Stat } from "@/components/page-header";
import { Card, CardBody, CardHeader, CardTitle, Table, TH, TD, Empty, Badge } from "@/components/ui/primitives";
import { BarCard, PieCard } from "@/components/charts";
import { fmtDateTime, fmtINR, humanize, isoDay } from "@/lib/utils";

export default async function Dashboard() {
  const me = await requireProfile();
  const sb = await createClient();
  const day = isoDay();
  const [stats, sources, perf, report, followups, webinars] = await Promise.all([
    sb.rpc("dashboard_stats"),
    sb.rpc("lead_source_performance"),
    sb.rpc("employee_performance"),
    sb.rpc("report_data", { p_from: "2000-01-01", p_to: "2100-01-01" }),
    sb.from("lead_details").select("id, lead_code, full_name, status, next_follow_up_at, assigned_to_name")
      .not("status", "in", "(converted,lost)").lt("next_follow_up_at", day + "T23:59:59+05:30").order("next_follow_up_at").limit(8),
    sb.from("webinars").select("id, title, scheduled_at").eq("status", "scheduled").gte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(5),
  ]);
  const s = (stats.data ?? {}) as Record<string, number>;
  const err = stats.error?.message;

  return (
    <>
      <PageHeader title={`Welcome, ${me.full_name.split(" ")[0]}`} description="Live figures from your CRM database, scoped to what your role can see." />
      {err && <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">Could not load stats: {err}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Total leads" value={s.total_leads ?? 0} href="/leads" />
        <Stat label="New today" value={s.new_today ?? 0} />
        <Stat label="Contacted" value={s.contacted ?? 0} />
        <Stat label="Qualified+" value={s.qualified ?? 0} hint="Qualified through converted" />
        <Stat label="Converted" value={s.converted ?? 0} tone="good" href="/leads?status=converted" />
        <Stat label="Lost" value={s.lost ?? 0} href="/leads?status=lost" />
        <Stat label="Conversion rate" value={`${s.conversion_rate ?? 0}%`} />
        <Stat label="Follow-ups today" value={s.followups_today ?? 0} href="/tasks" />
        <Stat label="Overdue follow-ups" value={s.followups_overdue ?? 0} tone={s.followups_overdue ? "warn" : "default"} href="/tasks" />
        <Stat label="Upcoming webinars" value={s.upcoming_webinars ?? 0} hint="Next 30 days" href="/webinars" />
        <Stat label="Consultations booked" value={s.consultations_upcoming ?? 0} href="/consultations" />
        <Stat label="Revenue collected" value={fmtINR(s.revenue_collected)} tone="good" href="/payments" />
        <Stat label="Outstanding" value={fmtINR(s.outstanding)} tone={s.outstanding ? "warn" : "default"} href="/payments" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Lead source performance</CardTitle></CardHeader>
          <CardBody><BarCard data={(sources.data ?? []).map((r: any) => ({ ...r, leads: Number(r.leads), converted: Number(r.converted) }))} xKey="source"
            series={[{ key: "leads", label: "Leads" }, { key: "converted", label: "Converted" }]} /></CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Leads by status</CardTitle></CardHeader>
          <CardBody><PieCard data={((report.data?.by_status ?? []) as any[]).map((r) => ({ name: humanize(r.name), value: Number(r.value) }))} /></CardBody>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Follow-ups due or overdue</CardTitle><Link className="text-xs text-brand-700" href="/tasks">View all</Link></CardHeader>
          {followups.data?.length ? (
            <Table><thead><tr><TH>Lead</TH><TH>Status</TH><TH>Due</TH></tr></thead><tbody>
              {followups.data.map((l: any) => (
                <tr key={l.id}><TD><Link className="font-medium text-brand-700" href={`/leads/${l.id}`}>{l.full_name}</Link><div className="text-xs text-slate-400">{l.lead_code} · {l.assigned_to_name ?? "Unassigned"}</div></TD>
                  <TD><Badge value={l.status} /></TD><TD>{fmtDateTime(l.next_follow_up_at)}</TD></tr>
              ))}</tbody></Table>
          ) : <Empty>Nothing due. 🎉</Empty>}
        </Card>
        <Card>
          <CardHeader><CardTitle>Upcoming webinars</CardTitle><Link className="text-xs text-brand-700" href="/webinars">View all</Link></CardHeader>
          {webinars.data?.length ? (
            <ul className="divide-y divide-slate-100">{webinars.data.map((w: any) => (
              <li key={w.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <Link className="font-medium text-brand-700" href={`/webinars/${w.id}`}>{w.title}</Link><span className="text-slate-500">{fmtDateTime(w.scheduled_at)}</span>
              </li>))}</ul>
          ) : <Empty>No upcoming webinars.</Empty>}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>Employee performance</CardTitle></CardHeader>
        {perf.data?.length ? (
          <Table><thead><tr><TH>Employee</TH><TH>Role</TH><TH>Assigned</TH><TH>Converted</TH><TH>Conv. %</TH><TH>Calls/contacts</TH><TH>Tasks done</TH><TH>Tasks pending</TH><TH>Revenue</TH></tr></thead><tbody>
            {perf.data.map((p: any) => (
              <tr key={p.user_id}><TD className="font-medium">{p.full_name}</TD><TD>{humanize(p.role)}</TD><TD>{p.assigned_leads}</TD><TD>{p.converted}</TD>
                <TD>{p.conversion_rate ?? 0}%</TD><TD>{p.calls}</TD><TD>{p.tasks_completed}</TD><TD>{p.tasks_pending}</TD><TD>{fmtINR(p.revenue)}</TD></tr>
            ))}</tbody></Table>
        ) : <Empty>No data.</Empty>}
      </Card>
    </>
  );
}
