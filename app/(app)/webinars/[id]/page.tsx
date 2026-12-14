import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader, Stat } from "@/components/page-header";
import { Card, CardHeader, CardTitle, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { StatusSelect } from "@/components/status-select";
import { webinarFields, webinarRegistrationFields } from "@/lib/forms";
import { setRegistrationStatus } from "@/app/actions/misc";
import { fmtDateTime, toInputDateTime } from "@/lib/utils";

export default async function WebinarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const { data: w } = await sb.from("webinars").select("*").eq("id", id).maybeSingle();
  if (!w) notFound();
  const { data: regs } = await sb.from("webinar_registrations").select("id, status, registered_at, lead_id, contacts(full_name, email, phone)").eq("webinar_id", id).order("registered_at", { ascending: false });
  const canWrite = ["super_admin", "business_admin", "marketing_manager", "marketing_executive"].includes(me.role);
  const n = (s: string) => (regs ?? []).filter((r: any) => r.status === s).length;

  return (
    <>
      <PageHeader title={w.title} description={fmtDateTime(w.scheduled_at) + (w.join_url ? " · " + w.join_url : "")} actions={canWrite && <>
        <FormDialog entity="webinar_registration" title="Register attendee" trigger="+ Register attendee" fields={webinarRegistrationFields} hidden={{ webinar_id: id }} />
        <FormDialog entity="webinar" id={id} title="Edit webinar" trigger="Edit" variant="outline" fields={webinarFields(lk)} initial={{ ...w, scheduled_at: toInputDateTime(w.scheduled_at), host_id: w.host_id ?? "", campaign_id: w.campaign_id ?? "" }} wide />
      </>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Registered" value={regs?.length ?? 0} hint={w.capacity ? `of ${w.capacity}` : undefined} /><Stat label="Attended" value={n("attended")} tone="good" /><Stat label="No-show" value={n("no_show")} /><Stat label="Cancelled" value={n("cancelled")} />
      </div>
      <Card><CardHeader><CardTitle>Registrations</CardTitle></CardHeader>
        {regs?.length ? <Table><thead><tr><TH>Name</TH><TH>Email</TH><TH>Phone</TH><TH>Registered</TH><TH>Status</TH></tr></thead><tbody>
          {regs.map((r: any) => <tr key={r.id}><TD className="font-medium">{r.lead_id ? <Link className="text-brand-700" href={`/leads/${r.lead_id}`}>{r.contacts?.full_name}</Link> : r.contacts?.full_name}</TD><TD>{r.contacts?.email ?? "—"}</TD><TD>{r.contacts?.phone ?? "—"}</TD><TD>{fmtDateTime(r.registered_at)}</TD>
            <TD>{canWrite ? <StatusSelect id={r.id} value={r.status} options={["registered", "attended", "no_show", "cancelled"]} action={setRegistrationStatus} /> : r.status}</TD></tr>)}</tbody></Table> : <Empty>No registrations yet.</Empty>}
      </Card>
      <p className="mt-3 text-xs text-slate-400">Registering queues a confirmation email in the message outbox (only if the attendee consented). No email provider is connected yet, so nothing is sent automatically.</p>
    </>
  );
}
