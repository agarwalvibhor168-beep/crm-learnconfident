import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Card, CardHeader, CardTitle, Empty, Table, TD, TH, Badge } from "@/components/ui/primitives";
import { ImportWizard } from "@/components/import-wizard";
import { fmtDateTime } from "@/lib/utils";

export default async function ImportPage() {
  const me = await requireProfile();
  const sb = await createClient();
  const { data: jobs } = await sb.from("import_jobs").select("id, file_name, status, total_rows, imported_rows, duplicate_rows, error_rows, created_at, created_by").order("created_at", { ascending: false }).limit(25);
  const { data: people } = await sb.from("profiles").select("id, full_name");
  const who = (id: string) => people?.find((p: any) => p.id === id)?.full_name ?? "—";
  const allowed = ["super_admin", "business_admin", "sales_manager", "marketing_manager", "marketing_executive"].includes(me.role);

  return (
    <>
      <PageHeader title="Import leads" description="CSV / Excel import with column mapping, validation and duplicate detection." />
      {allowed ? <ImportWizard /> : <Card><div className="p-4 text-sm text-slate-600">Your role can't bulk-import leads. Ask a manager, or add leads one by one.</div></Card>}
      <Card className="mt-4">
        <CardHeader><CardTitle>Import history</CardTitle></CardHeader>
        {jobs?.length ? <Table><thead><tr><TH>File</TH><TH>By</TH><TH>When</TH><TH>Status</TH><TH>Rows</TH><TH>Imported</TH><TH>Duplicates</TH><TH>Errors</TH><TH></TH></tr></thead><tbody>
          {jobs.map((j: any) => <tr key={j.id}><TD>{j.file_name}</TD><TD>{who(j.created_by)}</TD><TD>{fmtDateTime(j.created_at)}</TD><TD><Badge value={j.status === "completed" ? "done" : j.status === "failed" ? "failed" : "pending"} label={j.status} /></TD>
            <TD>{j.total_rows}</TD><TD>{j.imported_rows}</TD><TD>{j.duplicate_rows}</TD><TD>{j.error_rows}</TD>
            <TD>{j.error_rows > 0 && <a className="text-brand-700 hover:underline" href={`/api/import/${j.id}/errors`}>Error CSV</a>}</TD></tr>)}</tbody></Table> : <Empty>No imports yet.</Empty>}
      </Card>
      <p className="mt-4 text-xs text-slate-400"><Link href="/leads" className="hover:underline">← Back to leads</Link></p>
    </>
  );
}
