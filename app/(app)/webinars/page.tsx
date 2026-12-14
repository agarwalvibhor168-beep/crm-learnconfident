import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { webinarFields } from "@/lib/forms";
import { fmtDateTime } from "@/lib/utils";

export default async function Webinars() {
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const [{ data: webs }, { data: regs }] = await Promise.all([
    sb.from("webinars").select("*").order("scheduled_at", { ascending: false }),
    sb.from("webinar_registrations").select("webinar_id, status"),
  ]);
  const canWrite = ["super_admin", "business_admin", "marketing_manager", "marketing_executive"].includes(me.role);
  const c = (id: string, s?: string) => (regs ?? []).filter((r: any) => r.webinar_id === id && (!s || r.status === s)).length;
  return (
    <>
      <PageHeader title="Webinars" actions={canWrite && <FormDialog entity="webinar" title="New webinar" trigger="+ New webinar" fields={webinarFields(lk)} initial={{ status: "scheduled", duration_minutes: 60 }} wide />} />
      <Card>
        {webs?.length ? <Table><thead><tr><TH>Webinar</TH><TH>When</TH><TH>Host</TH><TH>Status</TH><TH>Registered</TH><TH>Attended</TH><TH>Capacity</TH></tr></thead><tbody>
          {webs.map((w: any) => <tr key={w.id}><TD><Link className="font-medium text-brand-700" href={`/webinars/${w.id}`}>{w.title}</Link></TD><TD>{fmtDateTime(w.scheduled_at)}</TD>
            <TD>{lk.employees.find((e) => e.id === w.host_id)?.full_name ?? "—"}</TD><TD><Badge value={w.status} /></TD><TD>{c(w.id)}</TD><TD>{c(w.id, "attended")}</TD><TD>{w.capacity ?? "—"}</TD></tr>)}</tbody></Table> : <Empty>No webinars yet.</Empty>}
      </Card>
    </>
  );
}
