import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Button, Card, Empty, Input, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { organizationFields } from "@/lib/forms";
import { safeSearch } from "@/lib/utils";

export async function OrgList({ type, q }: { type: "college" | "corporate"; q?: string }) {
  const me = await requireProfile();
  const sb = await createClient();
  let query = sb.from("organizations").select("id, name, city, state, website, created_at").eq("org_type", type).order("name");
  const term = q ? safeSearch(q) : "";
  if (term) query = query.or(`name.ilike.%${term}%,city.ilike.%${term}%`);
  const { data: orgs } = await query;
  const ids = (orgs ?? []).map((o: any) => o.id);
  const [{ data: contacts }, { data: deals }] = ids.length ? await Promise.all([
    sb.from("contacts").select("organization_id").in("organization_id", ids),
    sb.from("deals").select("organization_id, stage").in("organization_id", ids),
  ]) : [{ data: [] }, { data: [] }];
  const cnt = (arr: any[] | null, id: string) => (arr ?? []).filter((x) => x.organization_id === id).length;
  const base = type === "college" ? "colleges" : "corporates";
  const canCreate = ["super_admin", "business_admin", "partnership_manager", "sales_manager"].includes(me.role);

  return (
    <>
      <PageHeader title={type === "college" ? "Colleges" : "Corporates"} description="Organizations, their contacts and partnership deals."
        actions={canCreate && <FormDialog entity="organization" title={`New ${type}`} trigger={`+ New ${type}`} fields={organizationFields(type)} hidden={{ org_type: type }} />} />
      <Card>
        <form className="flex gap-2 border-b border-slate-100 p-3" method="get"><Input name="q" defaultValue={q} placeholder="Search name or city…" aria-label="Search" /><Button type="submit">Search</Button></form>
        {orgs?.length ? <Table><thead><tr><TH>Name</TH><TH>City</TH><TH>State</TH><TH>Contacts</TH><TH>Deals</TH></tr></thead><tbody>
          {orgs.map((o: any) => <tr key={o.id} className="hover:bg-slate-50"><TD><Link className="font-medium text-brand-700 hover:underline" href={`/${base}/${o.id}`}>{o.name}</Link></TD>
            <TD>{o.city ?? "—"}</TD><TD>{o.state ?? "—"}</TD><TD>{cnt(contacts, o.id)}</TD><TD>{cnt(deals, o.id)}</TD></tr>)}</tbody></Table> : <Empty>No {base} yet.</Empty>}
      </Card>
    </>
  );
}
