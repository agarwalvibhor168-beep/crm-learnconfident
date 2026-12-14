import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Stat } from "@/components/page-header";
import { Badge, Button, Card, Empty, Select, Table, TD, TH } from "@/components/ui/primitives";
import { FormDialog } from "@/components/form-dialog";
import { ActionButton } from "@/components/action-button";
import { paymentFields } from "@/lib/forms";
import { PAYMENT_STATUSES } from "@/lib/constants";
import { markPaymentPaid } from "@/app/actions/misc";
import { fmtDate, fmtDateTime, fmtINR, isoDay } from "@/lib/utils";

export default async function Payments({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const p = await searchParams;
  const me = await requireProfile();
  const sb = await createClient();
  let q = sb.from("payments").select("id, amount, status, method, reference, due_date, paid_at, enrollment_id, enrollments(lead_id, services(name), leads(lead_code, contacts(full_name)))").order("created_at", { ascending: false }).limit(300);
  if (p.status) q = q.eq("status", p.status);
  const [{ data }, { data: stats }, { data: enr }] = await Promise.all([
    q, sb.rpc("dashboard_stats"), sb.from("enrollment_summary").select("id, lead_code, full_name, service, balance").gt("balance", 0).order("enrolled_at", { ascending: false }).limit(300),
  ]);
  const canWrite = ["super_admin", "business_admin", "finance_executive"].includes(me.role);
  const today = isoDay();
  const overdue = (data ?? []).filter((x: any) => x.status === "pending" && x.due_date && x.due_date < today);
  const s = (stats ?? {}) as Record<string, number>;

  return (
    <>
      <PageHeader title="Payments" description="Record installments against enrollments. A lead converts automatically once fully paid."
        actions={canWrite && <FormDialog entity="payment" title="Record payment" trigger="+ Record payment" wide
          fields={paymentFields((enr ?? []).map((e: any) => ({ value: e.id, label: `${e.lead_code} · ${e.full_name} · ${e.service} · balance ${fmtINR(e.balance)}` })))} initial={{ status: "paid" }} />} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Collected" value={fmtINR(s.revenue_collected)} tone="good" /><Stat label="Outstanding (scheduled)" value={fmtINR(s.outstanding)} />
        <Stat label="Overdue installments" value={overdue.length} tone={overdue.length ? "warn" : "default"} hint={fmtINR(overdue.reduce((a: number, x: any) => a + Number(x.amount), 0))} />
        <Stat label="Enrollments with balance" value={enr?.length ?? 0} />
      </div>
      <form className="mb-3 flex gap-2" method="get"><Select name="status" defaultValue={p.status ?? ""} className="w-44" aria-label="Status"><option value="">All statuses</option>{PAYMENT_STATUSES.map((x) => <option key={x}>{x}</option>)}</Select><Button type="submit" variant="outline">Filter</Button></form>
      <Card>
        {data?.length ? <Table><thead><tr><TH>Student</TH><TH>Service</TH><TH>Amount</TH><TH>Status</TH><TH>Due</TH><TH>Paid</TH><TH>Method / ref</TH><TH></TH></tr></thead><tbody>
          {data.map((x: any) => { const l = x.enrollments?.leads; const od = x.status === "pending" && x.due_date && x.due_date < today; return (
            <tr key={x.id}><TD><Link className="font-medium text-brand-700" href={`/leads/${x.enrollments?.lead_id}`}>{l?.contacts?.full_name}</Link><div className="text-xs text-slate-400">{l?.lead_code}</div></TD><TD>{x.enrollments?.services?.name}</TD><TD>{fmtINR(x.amount)}</TD>
              <TD><Badge value={od ? "failed" : x.status} label={od ? "overdue" : x.status} /></TD><TD>{fmtDate(x.due_date)}</TD><TD>{fmtDateTime(x.paid_at)}</TD><TD>{[x.method, x.reference].filter(Boolean).join(" · ") || "—"}</TD>
              <TD>{canWrite && x.status === "pending" && <ActionButton action={markPaymentPaid.bind(null, x.id)}>Mark paid</ActionButton>}</TD></tr>); })}</tbody></Table> : <Empty>No payments recorded.</Empty>}
      </Card>
    </>
  );
}
