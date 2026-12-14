import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { ActionButton } from "@/components/action-button";
import { StatusSelect } from "@/components/status-select";
import { createEmployee } from "@/app/actions/employees";
import { setEmployeeActive, setEmployeeRole } from "@/app/actions/misc";
import { employeeFields } from "@/lib/forms";
import { ROLES } from "@/lib/constants";
import { fmtINR, humanize } from "@/lib/utils";

export default async function Employees() {
  const me = await requireProfile();
  const sb = await createClient();
  const admin = ["super_admin", "business_admin"].includes(me.role);
  const [{ data: people }, { data: perf }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, role, is_active, created_at").order("full_name"), sb.rpc("employee_performance"),
  ]);
  const pf = (id: string) => (perf ?? []).find((x: any) => x.user_id === id);
  return (
    <>
      <PageHeader title="Employees" description="Roles control what each person can see and do. Permissions are enforced in the database."
        actions={admin && <FormDialog entity="employee" title="Add employee" trigger="+ Add employee" fields={employeeFields} initial={{ role: "sales_executive" }} action={createEmployee} submitLabel="Create account" />} />
      <Card>
        {people?.length ? <Table><thead><tr><TH>Name</TH><TH>Role</TH><TH>Status</TH><TH>Leads</TH><TH>Converted</TH><TH>Tasks open</TH><TH>Revenue</TH><TH></TH></tr></thead><tbody>
          {people.map((e: any) => { const x = pf(e.id); return (
            <tr key={e.id}><TD><Link className="font-medium text-brand-700" href={`/employees/${e.id}`}>{e.full_name}</Link><div className="text-xs text-slate-400">{e.email}</div></TD>
              <TD>{admin && e.id !== me.id ? <StatusSelect id={e.id} value={e.role} options={ROLES} action={setEmployeeRole} /> : humanize(e.role)}</TD>
              <TD><Badge value={e.is_active ? "active" : "cancelled"} label={e.is_active ? "Active" : "Inactive"} /></TD>
              <TD>{x?.assigned_leads ?? "—"}</TD><TD>{x?.converted ?? "—"}</TD><TD>{x?.tasks_pending ?? "—"}</TD><TD>{x ? fmtINR(x.revenue) : "—"}</TD>
              <TD>{admin && e.id !== me.id && <ActionButton confirm={e.is_active ? `Deactivate ${e.full_name}? They will lose all access.` : undefined} action={setEmployeeActive.bind(null, e.id, !e.is_active)}>{e.is_active ? "Deactivate" : "Activate"}</ActionButton>}</TD></tr>); })}</tbody></Table> : <Empty>No employees.</Empty>}
      </Card>
    </>
  );
}
