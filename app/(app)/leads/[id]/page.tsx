import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardBody, CardHeader, CardTitle, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { ActionButton } from "@/components/action-button";
import { StatusSelect } from "@/components/status-select";
import { activityFields, consultationFields, enrollmentFields, leadUpdateFields, taskFields } from "@/lib/forms";
import { LEAD_STATUSES } from "@/lib/constants";
import { deleteLead, moveLead, setTaskStatus } from "@/app/actions/misc";
import { fmtDate, fmtDateTime, fmtINR, humanize, toInputDateTime } from "@/lib/utils";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const { data: lead } = await sb.from("lead_details").select("*").eq("id", id).maybeSingle();
  if (!lead) notFound();

  const [acts, tasks, cons, enr, assigns, consents] = await Promise.all([
    sb.from("activities").select("id, activity_type, subject, body, outcome, performed_by, occurred_at").eq("lead_id", id).order("occurred_at", { ascending: false }).limit(100),
    sb.from("tasks").select("id, title, due_at, status, assigned_to").eq("lead_id", id).order("due_at"),
    sb.from("consultations").select("id, scheduled_at, status, duration_minutes, consultant_id, meeting_url, outcome_notes").eq("lead_id", id).order("scheduled_at", { ascending: false }),
    sb.from("enrollment_summary").select("*").eq("lead_id", id),
    sb.from("lead_assignments").select("id, assigned_to, assigned_by, assigned_at").eq("lead_id", id).order("assigned_at", { ascending: false }),
    sb.from("communication_consents").select("channel, status, recorded_at").eq("contact_id", lead.contact_id).order("recorded_at", { ascending: false }),
  ]);
  const name = (uid?: string | null) => lk.employees.find((e) => e.id === uid)?.full_name ?? "—";
  const canAssign = ["super_admin", "business_admin", "sales_manager"].includes(me.role);
  const isAdmin = ["super_admin", "business_admin"].includes(me.role);
  const latestConsent = new Map<string, string>();
  for (const c of consents.data ?? []) if (!latestConsent.has(c.channel)) latestConsent.set(c.channel, c.status);

  const initial = { ...lead, next_follow_up_at: toInputDateTime(lead.next_follow_up_at) };

  return (
    <>
      <PageHeader title={lead.full_name} description={`${lead.lead_code} · created ${fmtDate(lead.created_at)}`} actions={<>
        <FormDialog entity="activity" title="Log activity" trigger="Log activity" variant="outline" fields={activityFields} hidden={{ lead_id: id }} initial={{ activity_type: "call" }} />
        <FormDialog entity="task" title="Add follow-up task" trigger="Add task" variant="outline" fields={taskFields(lk)} hidden={{ lead_id: id }} initial={{ priority: "medium", assigned_to: lead.assigned_to ?? "" }} />
        <FormDialog entity="consultation" title="Book consultation" trigger="Book consultation" variant="outline" fields={consultationFields(lk)} hidden={{ lead_id: id }} initial={{ status: "scheduled", duration_minutes: 30 }} />
        <FormDialog entity="enrollment" title="Enroll in a course / service" trigger="Enroll" variant="outline" fields={enrollmentFields(lk)} hidden={{ lead_id: id }} />
        <FormDialog entity="lead_update" id={id} title="Edit lead" trigger="Edit" fields={leadUpdateFields(lk, canAssign)} initial={initial} wide />
        {isAdmin && <ActionButton variant="danger" confirm="Delete this lead permanently? Leads with enrollments cannot be deleted." action={async () => { "use server"; return deleteLead(id); }}>Delete</ActionButton>}
      </>} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardBody className="space-y-2 text-sm">
              <div className="flex items-center justify-between"><span className="text-slate-500">Status</span><StatusSelect id={id} value={lead.status} options={LEAD_STATUSES} action={moveLead} /></div>
              {[
                ["Priority", <Badge key="p" value={lead.priority} />], ["Category", humanize(lead.category)], ["Email", lead.email ?? "—"], ["Phone", lead.phone ?? "—"],
                ["City / state", [lead.city, lead.state].filter(Boolean).join(", ") || "—"], ["College / company", lead.college_or_company ?? "—"],
                ["Qualification", lead.qualification ?? "—"], ["Graduation year", lead.graduation_year ?? "—"], ["Interested in", lead.service ?? "—"],
                ["Source", lead.source ?? "—"], ["Campaign", lead.campaign ?? "—"], ["Assigned to", lead.assigned_to_name ?? "Unassigned"],
                ["Last contacted", fmtDateTime(lead.last_contacted_at)], ["Next follow-up", fmtDateTime(lead.next_follow_up_at)],
              ].map(([k, v]) => <div key={String(k)} className="flex justify-between gap-3"><span className="text-slate-500">{k}</span><span className="text-right text-slate-800">{v as any}</span></div>)}
              {lead.notes && <div className="border-t border-slate-100 pt-2"><p className="text-slate-500">Notes</p><p className="whitespace-pre-wrap text-slate-800">{lead.notes}</p></div>}
              <div className="border-t border-slate-100 pt-2"><p className="text-slate-500">Communication consent</p>
                {latestConsent.size ? <div className="mt-1 flex flex-wrap gap-1">{[...latestConsent].map(([ch, st]) => <Badge key={ch} value={st} label={`${ch}: ${st}`} />)}</div> : <p className="text-slate-400">None recorded — automated messages are blocked</p>}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader><CardTitle>Assignment history</CardTitle></CardHeader>
            {assigns.data?.length ? <ul className="divide-y divide-slate-100 text-sm">{assigns.data.map((a: any) => (
              <li key={a.id} className="px-4 py-2"><span className="font-medium">{name(a.assigned_to)}</span> <span className="text-slate-400">by {name(a.assigned_by)} · {fmtDateTime(a.assigned_at)}</span></li>))}</ul> : <Empty>Never assigned.</Empty>}
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Enrollments & payments</CardTitle></CardHeader>
            {enr.data?.length ? <Table><thead><tr><TH>Service</TH><TH>Fee</TH><TH>Paid</TH><TH>Pending</TH><TH>Balance</TH><TH>Status</TH></tr></thead><tbody>
              {enr.data.map((e: any) => <tr key={e.id}><TD>{e.service}</TD><TD>{fmtINR(e.fee_agreed)}</TD><TD>{fmtINR(e.paid)}</TD><TD>{fmtINR(e.pending)}</TD><TD>{fmtINR(e.balance)}</TD><TD><Badge value={e.status} /></TD></tr>)}</tbody></Table> : <Empty>No enrollments yet.</Empty>}
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Tasks</CardTitle></CardHeader>
              {tasks.data?.length ? <ul className="divide-y divide-slate-100 text-sm">{tasks.data.map((t: any) => (
                <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2"><div><p className={t.status === "done" ? "text-slate-400 line-through" : ""}>{t.title}</p><p className="text-xs text-slate-400">{fmtDateTime(t.due_at)} · {name(t.assigned_to)}</p></div>
                  {t.status === "open" && <ActionButton action={setTaskStatus.bind(null, t.id, "done")}>Done</ActionButton>}</li>))}</ul> : <Empty>No tasks.</Empty>}
            </Card>
            <Card>
              <CardHeader><CardTitle>Consultations</CardTitle></CardHeader>
              {cons.data?.length ? <ul className="divide-y divide-slate-100 text-sm">{cons.data.map((c: any) => (
                <li key={c.id} className="px-4 py-2"><div className="flex items-center justify-between"><span>{fmtDateTime(c.scheduled_at)}</span><Badge value={c.status} /></div>
                  <p className="text-xs text-slate-400">{name(c.consultant_id)} · {c.duration_minutes} min</p>{c.outcome_notes && <p className="mt-1 text-slate-600">{c.outcome_notes}</p>}</li>))}</ul> : <Empty>None booked.</Empty>}
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle>Activity timeline</CardTitle></CardHeader>
            {acts.data?.length ? <ol className="divide-y divide-slate-100">{acts.data.map((a: any) => (
              <li key={a.id} className="px-4 py-3 text-sm">
                <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Badge value={a.activity_type === "status_change" ? "scheduled" : a.activity_type === "call" ? "contacted" : "gray"} label={humanize(a.activity_type)} /><span className="font-medium">{a.subject}</span></div>
                  <span className="whitespace-nowrap text-xs text-slate-400">{fmtDateTime(a.occurred_at)} · {name(a.performed_by)}</span></div>
                {a.body && <p className="mt-1 whitespace-pre-wrap text-slate-600">{a.body}</p>}{a.outcome && <p className="mt-0.5 text-xs text-slate-500">Outcome: {a.outcome}</p>}
              </li>))}</ol> : <Empty>No activity yet. Log a call to start the timeline.</Empty>}
          </Card>
        </div>
      </div>
      <p className="mt-4 text-xs text-slate-400"><Link href="/leads" className="hover:underline">← Back to leads</Link></p>
    </>
  );
}
