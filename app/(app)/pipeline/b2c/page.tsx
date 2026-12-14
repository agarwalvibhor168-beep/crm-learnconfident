import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Stat } from "@/components/page-header";
import { Card, CardBody, CardHeader, CardTitle, buttonVariants } from "@/components/ui/primitives";
import { Kanban, type KCard } from "@/components/kanban";
import { BarCard } from "@/components/charts";
import { LEAD_STATUSES, LEAD_STATUS_LABEL } from "@/lib/constants";
import { moveLead } from "@/app/actions/misc";
import { fmtDate } from "@/lib/utils";

export default async function B2CPipeline({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const { mine } = await searchParams;
  const me = await requireProfile();
  const sb = await createClient();
  let q = sb.from("lead_details").select("id, lead_code, full_name, service, assigned_to_name, priority, status, next_follow_up_at").order("created_at", { ascending: false }).limit(1000);
  if (mine) q = q.eq("assigned_to", me.id);
  const { data } = await q;
  const leads = data ?? [];
  const count = (s: string) => leads.filter((l: any) => l.status === s).length;
  const total = leads.length, converted = count("converted"), lost = count("lost");
  const closed = converted + lost;

  const cards: KCard[] = leads.map((l: any) => ({
    id: l.id, col: l.status, title: l.full_name, subtitle: l.service ?? l.lead_code, href: `/leads/${l.id}`, badge: l.priority,
    meta: l.next_follow_up_at ? "F/U " + fmtDate(l.next_follow_up_at) : l.assigned_to_name ?? "Unassigned",
  }));

  return (
    <>
      <PageHeader title="B2C pipeline" description="Drag a card to change its stage. Every move is logged in the lead's timeline." actions={
        <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={mine ? "/pipeline/b2c" : "/pipeline/b2c?mine=1"}>{mine ? "Show everyone's leads" : "Only my leads"}</Link>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Leads in pipeline" value={total} />
        <Stat label="Converted" value={converted} tone="good" />
        <Stat label="Overall conversion" value={`${total ? Math.round((1000 * converted) / total) / 10 : 0}%`} />
        <Stat label="Win rate (closed)" value={`${closed ? Math.round((1000 * converted) / closed) / 10 : 0}%`} hint={`${converted} won / ${lost} lost`} />
      </div>
      <Kanban columns={LEAD_STATUSES.map((s) => ({ id: s, label: LEAD_STATUS_LABEL[s] }))} cards={cards} onMove={moveLead} />
      <Card className="mt-4"><CardHeader><CardTitle>Leads per stage</CardTitle></CardHeader>
        <CardBody><BarCard data={LEAD_STATUSES.map((s) => ({ stage: LEAD_STATUS_LABEL[s], leads: count(s) }))} xKey="stage" series={[{ key: "leads", label: "Leads" }]} height={220} /></CardBody></Card>
      {total >= 1000 && <p className="mt-2 text-xs text-slate-400">Showing the 1,000 most recent leads.</p>}
    </>
  );
}
