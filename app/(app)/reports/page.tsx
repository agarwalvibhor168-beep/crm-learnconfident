import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Button, Card, CardBody, CardHeader, CardTitle, Empty, Input, Table, TD, TH } from "@/components/ui/primitives";
import { BarCard, LineCard, PieCard } from "@/components/charts";
import { fmtINR, humanize, isoDay } from "@/lib/utils";

export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const p = await searchParams;
  await requireProfile();
  const sb = await createClient();
  const to = p.to || isoDay();
  const from = p.from || isoDay(new Date(Date.now() - 180 * 864e5));
  const [{ data: r }, { data: sources }, { data: perf }] = await Promise.all([sb.rpc("report_data", { p_from: from, p_to: to }), sb.rpc("lead_source_performance"), sb.rpc("employee_performance")]);
  const rd = (r ?? {}) as Record<string, any[]>;
  const num = (rows: any[] | undefined, keys: string[]) => (rows ?? []).map((x) => ({ ...x, ...Object.fromEntries(keys.map((k) => [k, Number(x[k])])) }));
  return (
    <>
      <PageHeader title="Reports & analytics" description="All numbers are computed live from the database for the selected period." />
      <form className="mb-4 flex flex-wrap items-end gap-2" method="get">
        <label className="text-xs text-slate-500">From<Input type="date" name="from" defaultValue={from} /></label>
        <label className="text-xs text-slate-500">To<Input type="date" name="to" defaultValue={to} /></label>
        <Button type="submit">Apply</Button>
      </form>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Leads & conversions by month</CardTitle></CardHeader><CardBody><LineCard data={num(rd.monthly, ["leads", "converted"])} xKey="month" series={[{ key: "leads", label: "Leads" }, { key: "converted", label: "Converted" }]} /></CardBody></Card>
        <Card><CardHeader><CardTitle>Revenue collected by month</CardTitle></CardHeader><CardBody><BarCard money data={num(rd.revenue_monthly, ["revenue"])} xKey="month" series={[{ key: "revenue", label: "Revenue (INR)" }]} /></CardBody></Card>
        <Card><CardHeader><CardTitle>Pipeline distribution (B2C)</CardTitle></CardHeader><CardBody><BarCard horizontal data={num(rd.by_status, ["value"]).map((x) => ({ ...x, name: humanize(x.name) }))} xKey="name" series={[{ key: "value", label: "Leads" }]} /></CardBody></Card>
        <Card><CardHeader><CardTitle>Lead category</CardTitle></CardHeader><CardBody><PieCard data={num(rd.by_category, ["value"]).map((x) => ({ name: humanize(x.name), value: x.value }))} /></CardBody></Card>
        <Card><CardHeader><CardTitle>Source performance (all time)</CardTitle></CardHeader><CardBody><BarCard data={num(sources ?? [], ["leads", "converted"])} xKey="source" series={[{ key: "leads", label: "Leads" }, { key: "converted", label: "Converted" }]} /></CardBody></Card>
        <Card><CardHeader><CardTitle>B2B pipeline value by stage</CardTitle></CardHeader><CardBody><BarCard money data={num(rd.b2b_by_stage, ["value", "deals"]).map((x) => ({ ...x, name: humanize(x.name) }))} xKey="name" series={[{ key: "value", label: "Value (INR)" }]} /></CardBody></Card>
      </div>
      <Card className="mt-4"><CardHeader><CardTitle>Source conversion rates</CardTitle></CardHeader>
        {sources?.length ? <Table><thead><tr><TH>Source</TH><TH>Leads</TH><TH>Converted</TH><TH>Conversion</TH></tr></thead><tbody>{sources.map((s: any) => <tr key={s.source}><TD>{s.source}</TD><TD>{s.leads}</TD><TD>{s.converted}</TD><TD>{s.conversion_rate ?? 0}%</TD></tr>)}</tbody></Table> : <Empty>No data.</Empty>}</Card>
      <Card className="mt-4"><CardHeader><CardTitle>Sales & team performance</CardTitle></CardHeader>
        {perf?.length ? <Table><thead><tr><TH>Employee</TH><TH>Leads</TH><TH>Converted</TH><TH>Conv. %</TH><TH>Contacts</TH><TH>Revenue</TH></tr></thead><tbody>{perf.map((x: any) => <tr key={x.user_id}><TD className="font-medium">{x.full_name}</TD><TD>{x.assigned_leads}</TD><TD>{x.converted}</TD><TD>{x.conversion_rate ?? 0}%</TD><TD>{x.calls}</TD><TD>{fmtINR(x.revenue)}</TD></tr>)}</tbody></Table> : <Empty>No data.</Empty>}</Card>
    </>
  );
}
