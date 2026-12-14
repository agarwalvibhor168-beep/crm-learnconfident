import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardBody, CardHeader, CardTitle, Empty, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { ActionButton } from "@/components/action-button";
import { sourceFields } from "@/lib/forms";
import { runAutomationsNow, setAutoAssign, toggleSource } from "@/app/actions/misc";
import { fmtDateTime } from "@/lib/utils";

export default async function Settings() {
  const me = await requireProfile();
  if (!["super_admin", "business_admin"].includes(me.role)) redirect("/dashboard");
  const sb = await createClient();
  const [{ data: sources }, { data: setting }, { data: outbox }] = await Promise.all([
    sb.from("lead_sources").select("*").order("name"), sb.from("app_settings").select("value").eq("key", "auto_assign_enabled").maybeSingle(),
    sb.from("message_outbox").select("id, channel, template, status, scheduled_at:scheduled_for, contacts(full_name)").order("created_at", { ascending: false }).limit(30),
  ]);
  const autoAssign = setting?.value === true;
  const env = { webhook: !!process.env.GOOGLE_FORMS_WEBHOOK_SECRET, service: !!process.env.SUPABASE_SERVICE_ROLE_KEY };

  return (
    <>
      <PageHeader title="Admin settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Lead sources</CardTitle><FormDialog entity="lead_source" title="New lead source" trigger="+ Add" size="sm" fields={sourceFields} initial={{ is_active: true }} /></CardHeader>
          {sources?.length ? <Table><thead><tr><TH>Name</TH><TH>Status</TH><TH></TH></tr></thead><tbody>{sources.map((s: any) => <tr key={s.id}><TD>{s.name}</TD><TD><Badge value={s.is_active ? "active" : "cancelled"} label={s.is_active ? "Active" : "Inactive"} /></TD>
            <TD><ActionButton action={toggleSource.bind(null, s.id, !s.is_active)}>{s.is_active ? "Disable" : "Enable"}</ActionButton></TD></tr>)}</tbody></Table> : <Empty>No sources.</Empty>}
        </Card>
        <Card>
          <CardHeader><CardTitle>Automations</CardTitle></CardHeader>
          <CardBody className="space-y-3 text-sm">
            <div className="flex items-center justify-between"><div><p className="font-medium">Automatic lead assignment</p><p className="text-xs text-slate-500">Unassigned leads go to the sales executive with the fewest open leads.</p></div>
              <ActionButton action={setAutoAssign.bind(null, !autoAssign)}>{autoAssign ? "Turn off" : "Turn on"}</ActionButton></div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-3"><div><p className="font-medium">Run automations now</p><p className="text-xs text-slate-500">Follow-up, overdue-task, consultation, payment reminders and weekly summaries. Safe to run repeatedly — duplicates are suppressed.</p></div>
              <ActionButton variant="primary" action={runAutomationsNow}>Run now</ActionButton></div>
            <p className="rounded-md bg-slate-50 p-2 text-xs text-slate-600">Scheduled runs use Supabase <b>pg_cron</b> (every 15 min). If it isn't enabled in your project, enable it under Database → Extensions and re-run the last statement of migration 5.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Integrations & AI status</CardTitle></CardHeader>
          <CardBody className="space-y-2 text-sm">
            {[["Manual CSV / Excel import", true, "Ready"], ["Google Forms webhook (Apps Script)", env.webhook && env.service, env.webhook && env.service ? "Configured — POST /api/webhooks/google-forms" : "Not configured: set GOOGLE_FORMS_WEBHOOK_SECRET and SUPABASE_SERVICE_ROLE_KEY"],
              ["Direct Google Sheets sync", false, "Not connected — needs Google credentials; use CSV export or the Apps Script webhook meanwhile"],
              ["Email / WhatsApp sending", false, "Not connected — messages are queued in the outbox below, nothing is sent"],
              ["AI features (lead scoring, call summaries, suggestions)", false, "Not connected — no AI provider is integrated, so no AI output is shown anywhere"]].map(([n, ok, d]) => (
              <div key={String(n)} className="flex items-start justify-between gap-3"><div><p className="font-medium">{n}</p><p className="text-xs text-slate-500">{d}</p></div><Badge value={ok ? "active" : "pending"} label={ok ? "Ready" : "Not connected"} /></div>))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Message outbox (queued, not sent)</CardTitle></CardHeader>
          {outbox?.length ? <Table><thead><tr><TH>To</TH><TH>Template</TH><TH>Channel</TH><TH>Status</TH></tr></thead><tbody>{outbox.map((m: any) => <tr key={m.id}><TD>{m.contacts?.full_name}</TD><TD>{m.template}</TD><TD>{m.channel}</TD>
            <TD><Badge value={m.status === "queued" ? "pending" : "failed"} label={m.status.replace(/_/g, " ")} /></TD></tr>)}</tbody></Table> : <Empty>Nothing queued.</Empty>}
        </Card>
      </div>
      <p className="mt-4 text-xs text-slate-400">Import history: <Link href="/leads/import" className="text-brand-700">Leads → Import</Link> · Employees: <Link href="/employees" className="text-brand-700">Employees</Link></p>
    </>
  );
}
