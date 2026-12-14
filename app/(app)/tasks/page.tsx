import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getLookups } from "@/lib/lookups";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardHeader, CardTitle, Empty, Select, Button, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { ActionButton } from "@/components/action-button";
import { taskFields } from "@/lib/forms";
import { markNotificationsRead, setTaskStatus } from "@/app/actions/misc";
import { fmtDateTime } from "@/lib/utils";

export default async function Tasks({ searchParams }: { searchParams: Promise<{ scope?: string; status?: string }> }) {
  const p = await searchParams;
  const me = await requireProfile();
  const sb = await createClient();
  const lk = await getLookups();
  const scope = p.scope ?? "mine"; const status = p.status ?? "open";

  let tq = sb.from("tasks").select("id, title, due_at, status, priority, assigned_to, lead_id, deal_id").order("due_at", { ascending: true, nullsFirst: false }).limit(300);
  if (scope === "mine") tq = tq.eq("assigned_to", me.id);
  if (status !== "all") tq = tq.eq("status", status);
  let fq = sb.from("lead_details").select("id, lead_code, full_name, status, next_follow_up_at, assigned_to_name").not("status", "in", "(converted,lost)").not("next_follow_up_at", "is", null)
    .lt("next_follow_up_at", new Date(Date.now() + 24 * 3600e3).toISOString()).order("next_follow_up_at").limit(100);
  if (scope === "mine") fq = fq.eq("assigned_to", me.id);
  const [{ data: tasks }, { data: follow }, { data: notes }] = await Promise.all([
    tq, fq, sb.from("notifications").select("id, title, body, type, entity_type, entity_id, read_at, created_at").eq("user_id", me.id).order("created_at", { ascending: false }).limit(30),
  ]);
  const name = (u?: string | null) => lk.employees.find((e) => e.id === u)?.full_name ?? "—";
  const now = Date.now();
  const unread = (notes ?? []).filter((n: any) => !n.read_at).length;
  const href = (n: any) => (n.entity_type === "lead" ? `/leads/${n.entity_id}` : n.entity_type === "payment" ? "/payments" : n.entity_type === "consultation" ? "/consultations" : "/tasks");

  return (
    <>
      <PageHeader title="Tasks & follow-ups" actions={<FormDialog entity="task" title="New task" trigger="+ New task" fields={taskFields(lk)} initial={{ priority: "medium", assigned_to: me.id }} />} />
      <form className="mb-4 flex flex-wrap gap-2" method="get">
        <Select name="scope" defaultValue={scope} className="w-44" aria-label="Scope"><option value="mine">My items</option><option value="all">Everyone I can see</option></Select>
        <Select name="status" defaultValue={status} className="w-40" aria-label="Task status"><option value="open">Open</option><option value="done">Done</option><option value="all">All</option></Select>
        <Button type="submit" variant="outline">Apply</Button>
      </form>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Tasks</CardTitle></CardHeader>
          {tasks?.length ? <Table><thead><tr><TH>Task</TH><TH>Due</TH><TH>Priority</TH><TH>Owner</TH><TH></TH></tr></thead><tbody>
            {tasks.map((t: any) => { const overdue = t.status === "open" && t.due_at && new Date(t.due_at).getTime() < now; return (
              <tr key={t.id}><TD>{t.lead_id ? <Link className="text-brand-700 hover:underline" href={`/leads/${t.lead_id}`}>{t.title}</Link> : t.deal_id ? <Link className="text-brand-700 hover:underline" href={`/pipeline/b2b/${t.deal_id}`}>{t.title}</Link> : t.title}</TD>
                <TD className={overdue ? "font-medium text-red-600" : ""}>{fmtDateTime(t.due_at)}{overdue && " · overdue"}</TD><TD><Badge value={t.priority} /></TD><TD>{name(t.assigned_to)}</TD>
                <TD>{t.status === "open" ? <ActionButton action={setTaskStatus.bind(null, t.id, "done")}>Done</ActionButton> : <Badge value={t.status} />}</TD></tr>); })}</tbody></Table> : <Empty>No tasks.</Empty>}</Card>
        <Card><CardHeader><CardTitle>Lead follow-ups due or overdue</CardTitle></CardHeader>
          {follow?.length ? <Table><thead><tr><TH>Lead</TH><TH>Status</TH><TH>Due</TH></tr></thead><tbody>
            {follow.map((l: any) => <tr key={l.id}><TD><Link className="font-medium text-brand-700" href={`/leads/${l.id}`}>{l.full_name}</Link><div className="text-xs text-slate-400">{l.lead_code} · {l.assigned_to_name ?? "Unassigned"}</div></TD><TD><Badge value={l.status} /></TD>
              <TD className={new Date(l.next_follow_up_at).getTime() < now ? "text-red-600" : ""}>{fmtDateTime(l.next_follow_up_at)}</TD></tr>)}</tbody></Table> : <Empty>No follow-ups due.</Empty>}</Card>
      </div>
      <Card className="mt-4" id="notifications">
        <CardHeader><CardTitle>Notifications {unread > 0 && <span className="ml-1 rounded-full bg-red-600 px-1.5 text-[10px] text-white">{unread}</span>}</CardTitle>{unread > 0 && <ActionButton action={markNotificationsRead}>Mark all read</ActionButton>}</CardHeader>
        {notes?.length ? <ul className="divide-y divide-slate-100">{notes.map((n: any) => <li key={n.id} className={`px-4 py-2.5 text-sm ${n.read_at ? "text-slate-400" : ""}`}>
          <Link href={href(n)} className="font-medium hover:underline">{n.title}</Link>{n.body && <span className="ml-2">{n.body}</span>}<span className="ml-2 text-xs text-slate-400">{fmtDateTime(n.created_at)}</span></li>)}</ul> : <Empty>No notifications.</Empty>}
      </Card>
    </>
  );
}
