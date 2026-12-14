import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { serviceFields } from "@/lib/forms";
import { fmtINR, humanize } from "@/lib/utils";

export default async function Services() {
  const me = await requireProfile();
  const sb = await createClient();
  const { data } = await sb.from("services").select("*").order("name");
  const admin = ["super_admin", "business_admin"].includes(me.role);
  return (
    <>
      <PageHeader title="Courses & services" actions={admin && <FormDialog entity="service" title="New course / service" trigger="+ New" fields={serviceFields} initial={{ service_type: "course", is_active: true, price: 0 }} />} />
      <Card>
        {data?.length ? <Table><thead><tr><TH>Name</TH><TH>Type</TH><TH>Price</TH><TH>Duration</TH><TH>Status</TH><TH></TH></tr></thead><tbody>
          {data.map((s: any) => <tr key={s.id}><TD><div className="font-medium">{s.name}</div><div className="text-xs text-slate-400">{s.description}</div></TD><TD>{humanize(s.service_type)}</TD><TD>{fmtINR(s.price)}</TD><TD>{s.duration_text ?? "—"}</TD>
            <TD><Badge value={s.is_active ? "active" : "cancelled"} label={s.is_active ? "Active" : "Inactive"} /></TD>
            <TD>{admin && <FormDialog entity="service" id={s.id} title="Edit" trigger="Edit" size="sm" variant="ghost" fields={serviceFields} initial={s} />}</TD></tr>)}</tbody></Table> : <Empty>No services yet.</Empty>}
      </Card>
    </>
  );
}
