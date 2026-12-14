import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardBody, CardHeader, CardTitle, Empty } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { ActionButton } from "@/components/action-button";
import { StatusSelect } from "@/components/status-select";
import { activityFields, dealFields, taskFields } from "@/lib/forms";
import { B2B_STAGES } from "@/lib/constants";
import { moveDeal, setTaskStatus } from "@/app/actions/misc";
import { fmtDate, fmtDateTime, fmtINR, humanize, toInputDateTime } from "@/lib/utils";

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const { data: deal } = await sb.from("deals").select("*, organizations(id, name, org_type, city)").eq("id", id).maybeSingle();
  if (!deal) notFound();
  const [{ data: contacts }, { data: acts }, { data: tasks }] = await Promise.all([
    sb.from("contacts").select("id, full_name, designation, email, phone").eq("organization_id", deal.organization_id),
    sb.from("activities").select("id, activity_type, subject, body, outcome, performed_by, occurred_at").eq("deal_id", id).order("occurred_at", { ascending: false }),
    sb.from("tasks").select("id, title, due_at, status, assigned_to").eq("deal_id", id).order("due_at"),
  ]);
  const name = (u?: string | null) => lk.employees.find((e) => e.id === u)?.full_name ?? "—";
  const org = deal.organizations;
  const orgOpts = [{ value: org.id, label: org.name }];
  const contactOpts = (contacts ?? []).map((c: any) => ({ value: c.id, label: c.full_name }));

  return (
    <>
      <PageHeader title={deal.title} description={`${org.name} · ${humanize(deal.deal_type)}`} actions={<>
        <FormDialog entity="activity" title="Log meeting / activity" trigger="Log activity" variant="outline" fields={activityFields} hidden={{ deal_id: id }} initial={{ activity_type: "meeting" }} />
        <FormDialog entity="task" title="Add task" trigger="Add task" variant="outline" fields={taskFields(lk)} hidden={{ deal_id: id }} initial={{ priority: "medium" }} />
        <FormDialog entity="deal" id={id} title="Edit deal" trigger="Edit" wide fields={dealFields(lk, orgOpts, [{ value: "", label: "— None —" }, ...contactOpts])}
          initial={{ ...deal, contact_id: deal.contact_id ?? "", owner_id: deal.owner_id ?? "", next_follow_up_at: toInputDateTime(deal.next_follow_up_at) }} />
      </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Deal</CardTitle></CardHeader>
          <CardBody className="space-y-2 text-sm">
            <div className="flex items-center justify-between"><span className="text-slate-500">Stage</span><StatusSelect id={id} value={deal.stage} options={B2B_STAGES} action={moveDeal} /></div>
            {[["Organization", <Link key="o" className="text-brand-700" href={`/${org.org_type === "college" ? "colleges" : "corporates"}/${org.id}`}>{org.name}</Link>], ["Value", deal.value ? fmtINR(deal.value) : "—"],
              ["Owner", name(deal.owner_id)], ["Expected close", fmtDate(deal.expected_close)], ["Next follow-up", fmtDateTime(deal.next_follow_up_at)]].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-3"><span className="text-slate-500">{k}</span><span>{v as any}</span></div>))}
            {deal.notes && <p className="whitespace-pre-wrap border-t border-slate-100 pt-2">{deal.notes}</p>}
            <div className="border-t border-slate-100 pt-2"><p className="mb-1 text-slate-500">Contacts</p>
              {contacts?.length ? contacts.map((c: any) => <p key={c.id}>{c.full_name} <span className="text-xs text-slate-400">{c.designation} · {c.email ?? c.phone}</span></p>) : <p className="text-slate-400">No contacts yet — add them on the organization page.</p>}</div>
          </CardBody>
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Card><CardHeader><CardTitle>Tasks</CardTitle></CardHeader>
            {tasks?.length ? <ul className="divide-y divide-slate-100 text-sm">{tasks.map((t: any) => <li key={t.id} className="flex items-center justify-between px-4 py-2">
              <div><p className={t.status === "done" ? "text-slate-400 line-through" : ""}>{t.title}</p><p className="text-xs text-slate-400">{fmtDateTime(t.due_at)} · {name(t.assigned_to)}</p></div>
              {t.status === "open" && <ActionButton action={setTaskStatus.bind(null, t.id, "done")}>Done</ActionButton>}</li>)}</ul> : <Empty>No tasks.</Empty>}</Card>
          <Card><CardHeader><CardTitle>Meetings & activity</CardTitle></CardHeader>
            {acts?.length ? <ol className="divide-y divide-slate-100">{acts.map((a: any) => <li key={a.id} className="px-4 py-3 text-sm">
              <div className="flex justify-between"><span><Badge value="scheduled" label={humanize(a.activity_type)} /> <b className="ml-1">{a.subject}</b></span><span className="text-xs text-slate-400">{fmtDateTime(a.occurred_at)} · {name(a.performed_by)}</span></div>
              {a.body && <p className="mt-1 whitespace-pre-wrap text-slate-600">{a.body}</p>}{a.outcome && <p className="text-xs text-slate-500">Outcome: {a.outcome}</p>}</li>)}</ol> : <Empty>No activity logged.</Empty>}</Card>
        </div>
      </div>
    </>
  );
}
