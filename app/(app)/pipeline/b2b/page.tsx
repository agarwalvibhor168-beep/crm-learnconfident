import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader, Stat } from "@/components/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/primitives";
import { Kanban, type KCard } from "@/components/kanban";
import { BarCard } from "@/components/charts";
import { FormDialog } from "@/components/form-dialog";
import { dealFields } from "@/lib/forms";
import { B2B_STAGES, humanize } from "@/lib/constants-b2b";
import { moveDeal } from "@/app/actions/misc";
import { fmtINR } from "@/lib/utils";

export default async function B2BPipeline() {
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const [{ data: deals }, { data: orgs }] = await Promise.all([
    sb.from("deals").select("id, title, stage, value, deal_type, organization_id, owner_id, organizations(name)").order("created_at", { ascending: false }).limit(1000),
    sb.from("organizations").select("id, name, org_type").order("name"),
  ]);
  const list = deals ?? [];
  const sum = (stage: string) => list.filter((d: any) => d.stage === stage).reduce((s: number, d: any) => s + Number(d.value ?? 0), 0);
  const won = list.filter((d: any) => d.stage === "partnership_won"), lost = list.filter((d: any) => d.stage === "lost");
  const open = list.filter((d: any) => !["partnership_won", "lost"].includes(d.stage));
  const cards: KCard[] = list.map((d: any) => ({
    id: d.id, col: d.stage, title: d.title, subtitle: d.organizations?.name, href: `/pipeline/b2b/${d.id}`, badge: d.deal_type,
    meta: d.value ? fmtINR(d.value) : lk.employees.find((e) => e.id === d.owner_id)?.full_name,
  }));
  const canCreate = ["super_admin", "business_admin", "partnership_manager", "sales_manager"].includes(me.role);

  return (
    <>
      <PageHeader title="B2B partnership pipeline" description="Colleges and corporates. Drag deals between stages." actions={
        canCreate && <FormDialog entity="deal" title="New deal" trigger="+ New deal" wide
          fields={dealFields(lk, [{ value: "", label: "Select organization" }, ...(orgs ?? []).map((o: any) => ({ value: o.id, label: `${o.name} (${o.org_type})` }))])}
          initial={{ stage: "target_identified", deal_type: "workshop", owner_id: me.id }} />} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Open deals" value={open.length} hint={fmtINR(open.reduce((s: number, d: any) => s + Number(d.value ?? 0), 0))} />
        <Stat label="Partnerships won" value={won.length} tone="good" hint={fmtINR(sum("partnership_won"))} />
        <Stat label="Lost" value={lost.length} />
        <Stat label="Win rate (closed)" value={`${won.length + lost.length ? Math.round((1000 * won.length) / (won.length + lost.length)) / 10 : 0}%`} />
      </div>
      <Kanban columns={B2B_STAGES.map((s) => ({ id: s, label: humanize(s) }))} cards={cards} onMove={moveDeal} />
      <Card className="mt-4"><CardHeader><CardTitle>Pipeline value by stage</CardTitle></CardHeader>
        <CardBody><BarCard money data={B2B_STAGES.map((s) => ({ stage: humanize(s), value: sum(s) }))} xKey="stage" series={[{ key: "value", label: "Value (INR)" }]} height={220} /></CardBody></Card>
    </>
  );
}
