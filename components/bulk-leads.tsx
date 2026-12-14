"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Select, Table, TH, TD, Empty } from "@/components/ui/primitives";
import { bulkAssign, bulkStatus } from "@/app/actions/misc";
import { LEAD_STATUSES } from "@/lib/constants";
import { fmtDate, fmtDateTime, humanize } from "@/lib/utils";

export type LeadRow = {
  id: string; lead_code: string; full_name: string; email: string | null; phone: string | null; city: string | null;
  college_or_company: string | null; service: string | null; source: string | null; assigned_to_name: string | null;
  status: string; priority: string; next_follow_up_at: string | null; last_contacted_at: string | null; created_at: string;
};

export function LeadTable({ rows, employees, canAssign, sortHref }: {
  rows: LeadRow[]; employees: { id: string; full_name: string }[]; canAssign: boolean; sortHref: Record<string, string>;
}) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [assignee, setAssignee] = useState("");
  const [status, setStatus] = useState("contacted");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = (fn: () => Promise<{ error?: string; message?: string }>) => start(async () => {
    const r = await fn();
    setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: r.message ?? "Done" });
    if (!r.error) { setSel(new Set()); router.refresh(); }
  });

  const head = (key: string, label: string) => <TH><Link href={sortHref[key]} className="hover:text-brand-700">{label}</Link></TH>;

  return (
    <div>
      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2 text-sm">
          <span className="font-medium text-brand-700">{sel.size} selected</span>
          {canAssign && (<>
            <Select className="h-8 w-44 py-1" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assign to">
              <option value="">Unassigned</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </Select>
            <Button size="sm" disabled={pending} onClick={() => run(() => bulkAssign([...sel], assignee || null))}>Assign</Button>
          </>)}
          <Select className="h-8 w-48 py-1" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Set status">
            {LEAD_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </Select>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => bulkStatus([...sel], status))}>Set status</Button>
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`px-3 py-2 text-sm ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {rows.length === 0 ? <Empty>No leads match these filters.</Empty> : (
        <Table>
          <thead><tr>
            <TH className="w-8"><input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></TH>
            {head("lead_code", "ID")}{head("full_name", "Name")}<TH>Contact</TH><TH>College / company</TH><TH>Interested in</TH><TH>Source</TH><TH>Assigned</TH>
            {head("status", "Status")}{head("priority", "Priority")}{head("next_follow_up_at", "Next follow-up")}{head("last_contacted_at", "Last contacted")}{head("created_at", "Created")}
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <TD><input type="checkbox" aria-label={`Select ${r.full_name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></TD>
                <TD className="whitespace-nowrap text-xs text-slate-500">{r.lead_code}</TD>
                <TD><Link href={`/leads/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.full_name}</Link><div className="text-xs text-slate-400">{r.city}</div></TD>
                <TD><div>{r.email}</div><div className="text-xs text-slate-400">{r.phone}</div></TD>
                <TD>{r.college_or_company ?? "—"}</TD><TD>{r.service ?? "—"}</TD><TD>{r.source ?? "—"}</TD>
                <TD className="whitespace-nowrap">{r.assigned_to_name ?? <span className="text-slate-400">Unassigned</span>}</TD>
                <TD><Badge value={r.status} /></TD><TD><Badge value={r.priority} /></TD>
                <TD className="whitespace-nowrap">{fmtDateTime(r.next_follow_up_at)}</TD>
                <TD className="whitespace-nowrap">{fmtDate(r.last_contacted_at)}</TD><TD className="whitespace-nowrap">{fmtDate(r.created_at)}</TD>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
