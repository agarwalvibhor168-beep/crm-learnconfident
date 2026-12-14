import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardHeader, CardTitle, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { contactFields, dealFields, organizationFields } from "@/lib/forms";
import { fmtINR, humanize } from "@/lib/utils";

export async function OrgDetail({ id }: { id: string }) {
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const { data: org } = await sb.from("organizations").select("*").eq("id", id).maybeSingle();
  if (!org) notFound();
  const [{ data: contacts }, { data: deals }] = await Promise.all([
    sb.from("contacts").select("id, contact_type, full_name, email, phone, designation, department").eq("organization_id", id).order("full_name"),
    sb.from("deals").select("id, title, stage, value, deal_type").eq("organization_id", id).order("created_at", { ascending: false }),
  ]);
  const canEdit = ["super_admin", "business_admin", "partnership_manager", "sales_manager"].includes(me.role);
  const base = org.org_type === "college" ? "colleges" : "corporates";

  return (
    <>
      <PageHeader title={org.name} description={[humanize(org.org_type), org.city, org.state].filter(Boolean).join(" · ")} actions={canEdit && <>
        <FormDialog entity="contact" title="Add contact" trigger="+ Contact" variant="outline" fields={contactFields} hidden={{ organization_id: id }} initial={{ contact_type: org.org_type === "college" ? "placement_officer" : "hr" }} />
        <FormDialog entity="deal" title="New deal" trigger="+ Deal" variant="outline" wide fields={dealFields(lk, [{ value: id, label: org.name }], (contacts ?? []).map((c: any) => ({ value: c.id, label: c.full_name })))}
          initial={{ organization_id: id, stage: "target_identified", deal_type: "workshop" }} />
        <FormDialog entity="organization" id={id} title="Edit organization" trigger="Edit" fields={organizationFields(org.org_type)} hidden={{ org_type: org.org_type }} initial={org} />
      </>} />
      {org.notes && <p className="mb-4 whitespace-pre-wrap text-sm text-slate-600">{org.notes}</p>}
      <div className="space-y-4">
        <Card><CardHeader><CardTitle>Contacts</CardTitle></CardHeader>
          {contacts?.length ? <Table><thead><tr><TH>Name</TH><TH>Role</TH><TH>Designation</TH><TH>Email</TH><TH>Phone</TH><TH></TH></tr></thead><tbody>
            {contacts.map((c: any) => <tr key={c.id}><TD className="font-medium">{c.full_name}</TD><TD>{humanize(c.contact_type)}</TD><TD>{[c.designation, c.department].filter(Boolean).join(", ") || "—"}</TD><TD>{c.email ?? "—"}</TD><TD>{c.phone ?? "—"}</TD>
              <TD>{canEdit && <FormDialog entity="contact" id={c.id} title="Edit contact" trigger="Edit" size="sm" variant="ghost" fields={contactFields} hidden={{ organization_id: id }} initial={c} />}</TD></tr>)}</tbody></Table> : <Empty>No contacts yet.</Empty>}</Card>
        <Card><CardHeader><CardTitle>Deals</CardTitle></CardHeader>
          {deals?.length ? <Table><thead><tr><TH>Deal</TH><TH>Type</TH><TH>Stage</TH><TH>Value</TH></tr></thead><tbody>
            {deals.map((d: any) => <tr key={d.id}><TD><Link className="font-medium text-brand-700" href={`/pipeline/b2b/${d.id}`}>{d.title}</Link></TD><TD>{humanize(d.deal_type)}</TD><TD><Badge value={d.stage} /></TD><TD>{d.value ? fmtINR(d.value) : "—"}</TD></tr>)}</tbody></Table> : <Empty>No deals yet.</Empty>}</Card>
      </div>
      <p className="mt-4 text-xs text-slate-400"><Link href={`/${base}`} className="hover:underline">← Back</Link></p>
    </>
  );
}
