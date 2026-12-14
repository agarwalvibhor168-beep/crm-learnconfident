import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { campaignFields } from "@/lib/forms";
import { fmtDate, fmtINR } from "@/lib/utils";

export default async function Campaigns() {
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const { data } = await sb.from("campaign_stats").select("*").order("start_date", { ascending: false, nullsFirst: false });
  const canWrite = ["super_admin", "business_admin", "marketing_manager", "marketing_executive"].includes(me.role);
  return (
    <>
      <PageHeader title="Marketing campaigns" description="Leads and conversions attributed to each campaign (set the campaign on a lead to attribute it)."
        actions={canWrite && <FormDialog entity="campaign" title="New campaign" trigger="+ New campaign" fields={campaignFields(lk)} initial={{ status: "draft", owner_id: me.id }} wide />} />
      <Card>
        {data?.length ? <Table><thead><tr><TH>Campaign</TH><TH>Channel</TH><TH>Status</TH><TH>Dates</TH><TH>Budget</TH><TH>Leads</TH><TH>Converted</TH><TH>Cost / lead</TH><TH></TH></tr></thead><tbody>
          {data.map((c: any) => <tr key={c.id}><TD className="font-medium">{c.name}</TD><TD>{c.channel ?? "—"}</TD><TD><Badge value={c.status} /></TD><TD>{fmtDate(c.start_date)} – {fmtDate(c.end_date)}</TD>
            <TD>{c.budget ? fmtINR(c.budget) : "—"}</TD><TD>{c.leads}</TD><TD>{c.converted}</TD><TD>{c.budget && Number(c.leads) ? fmtINR(Number(c.budget) / Number(c.leads)) : "—"}</TD>
            <TD>{canWrite && <FormDialog entity="campaign" id={c.id} title="Edit campaign" trigger="Edit" size="sm" variant="ghost" fields={campaignFields(lk)} initial={{ ...c, owner_id: c.owner_id ?? "" }} wide />}</TD></tr>)}</tbody></Table> : <Empty>No campaigns yet.</Empty>}
      </Card>
    </>
  );
}
