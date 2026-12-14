import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Card, Empty, Select, Button, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { StatusSelect } from "@/components/status-select";
import { consultationFields } from "@/lib/forms";
import { CONSULT_STATUSES } from "@/lib/constants";
import { setConsultationStatus } from "@/app/actions/misc";
import { fmtDateTime, toInputDateTime } from "@/lib/utils";

export default async function Consultations({ searchParams }: { searchParams: Promise<{ status?: string; when?: string }> }) {
  const p = await searchParams;
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  let q = sb.from("consultations").select("id, lead_id, consultant_id, scheduled_at, duration_minutes, status, meeting_url, outcome_notes, leads(lead_code, contacts(full_name, phone))").order("scheduled_at", { ascending: p.when !== "past" }).limit(300);
  if (p.status) q = q.eq("status", p.status);
  if (p.when === "past") q = q.lt("scheduled_at", new Date().toISOString()); else if (p.when !== "all") q = q.gte("scheduled_at", new Date(Date.now() - 3600e3).toISOString());
  const [{ data }, { data: leadOpts }] = await Promise.all([q, sb.from("lead_details").select("id, lead_code, full_name").not("status", "in", "(lost)").order("created_at", { ascending: false }).limit(400)]);
  const canBook = ["super_admin", "business_admin", "sales_manager", "sales_executive"].includes(me.role);
  return (
    <>
      <PageHeader title="One-to-one consultations" actions={canBook && <FormDialog entity="consultation" title="Book consultation" trigger="+ Book consultation"
        fields={consultationFields(lk, (leadOpts ?? []).map((l: any) => ({ value: l.id, label: `${l.lead_code} · ${l.full_name}` })))} initial={{ status: "scheduled", duration_minutes: 30 }} wide />} />
      <form className="mb-4 flex flex-wrap gap-2" method="get">
        <Select name="when" defaultValue={p.when ?? "upcoming"} className="w-40" aria-label="When"><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="all">All</option></Select>
        <Select name="status" defaultValue={p.status ?? ""} className="w-44" aria-label="Status"><option value="">Any status</option>{CONSULT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Button type="submit" variant="outline">Apply</Button>
      </form>
      <Card>
        {data?.length ? <Table><thead><tr><TH>When</TH><TH>Student</TH><TH>Consultant</TH><TH>Duration</TH><TH>Status</TH><TH>Outcome</TH><TH></TH></tr></thead><tbody>
          {data.map((c: any) => <tr key={c.id}><TD className="whitespace-nowrap">{fmtDateTime(c.scheduled_at)}</TD>
            <TD><Link className="font-medium text-brand-700" href={`/leads/${c.lead_id}`}>{c.leads?.contacts?.full_name}</Link><div className="text-xs text-slate-400">{c.leads?.lead_code}</div></TD>
            <TD>{lk.employees.find((e) => e.id === c.consultant_id)?.full_name ?? "—"}</TD><TD>{c.duration_minutes} min</TD>
            <TD><StatusSelect id={c.id} value={c.status} options={CONSULT_STATUSES} action={setConsultationStatus} /></TD><TD className="max-w-xs truncate">{c.outcome_notes ?? "—"}</TD>
            <TD><FormDialog entity="consultation" id={c.id} title="Update consultation" trigger="Edit" size="sm" variant="ghost" fields={consultationFields(lk)} hidden={{ lead_id: c.lead_id }}
              initial={{ ...c, consultant_id: c.consultant_id ?? "", scheduled_at: toInputDateTime(c.scheduled_at) }} wide /></TD></tr>)}</tbody></Table> : <Empty>No consultations.</Empty>}
      </Card>
    </>
  );
}
