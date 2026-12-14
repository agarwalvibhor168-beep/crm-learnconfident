import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Stat } from "@/components/page-header";
import { Badge, Button, Card, Empty, Input, Select, Table, TD, TH } from "@/components/ui/primitives";
import { fmtDate, fmtINR, safeSearch } from "@/lib/utils";

export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; balance?: string }> }) {
  const p = await searchParams;
  await requireProfile();
  const sb = await createClient();
  let q = sb.from("enrollment_summary").select("*").order("enrolled_at", { ascending: false }).limit(500);
  const term = p.q ? safeSearch(p.q) : "";
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,lead_code.ilike.%${term}%`);
  if (p.status) q = q.eq("status", p.status);
  if (p.balance === "due") q = q.gt("balance", 0);
  const { data } = await q;
  const rows = data ?? [];
  const active = rows.filter((r: any) => r.status === "active").length;
  const due = rows.reduce((s: number, r: any) => s + Math.max(0, Number(r.balance)), 0);

  return (
    <>
      <PageHeader title="Students" description="Enrolled students, fees and balances. Enroll a lead from its detail page." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Enrollments" value={rows.length} /><Stat label="Active" value={active} tone="good" />
        <Stat label="Fees collected" value={fmtINR(rows.reduce((s: number, r: any) => s + Number(r.paid), 0))} /><Stat label="Balance due" value={fmtINR(due)} tone={due ? "warn" : "default"} />
      </div>
      <Card>
        <form className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-4" method="get">
          <Input name="q" defaultValue={p.q} placeholder="Search name, email, phone, ID…" aria-label="Search" />
          <Select name="status" defaultValue={p.status ?? ""} aria-label="Status"><option value="">All statuses</option>{["active", "completed", "dropped", "refunded"].map((s) => <option key={s}>{s}</option>)}</Select>
          <Select name="balance" defaultValue={p.balance ?? ""} aria-label="Balance"><option value="">Any balance</option><option value="due">Balance due</option></Select>
          <Button type="submit">Filter</Button>
        </form>
        {rows.length ? <Table><thead><tr><TH>Student</TH><TH>Course / service</TH><TH>Fee</TH><TH>Paid</TH><TH>Balance</TH><TH>Status</TH><TH>Enrolled</TH></tr></thead><tbody>
          {rows.map((r: any) => <tr key={r.id} className="hover:bg-slate-50"><TD><Link className="font-medium text-brand-700" href={`/leads/${r.lead_id}`}>{r.full_name}</Link><div className="text-xs text-slate-400">{r.lead_code} · {r.email ?? r.phone}</div></TD>
            <TD>{r.service}</TD><TD>{fmtINR(r.fee_agreed)}</TD><TD>{fmtINR(r.paid)}</TD><TD className={Number(r.balance) > 0 ? "font-medium text-amber-700" : ""}>{fmtINR(r.balance)}</TD><TD><Badge value={r.status} /></TD><TD>{fmtDate(r.enrolled_at)}</TD></tr>)}</tbody></Table> : <Empty>No enrollments yet.</Empty>}
      </Card>
    </>
  );
}
