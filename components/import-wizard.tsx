"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Badge, Card, CardBody, CardHeader, CardTitle, Select, Table, TH, TD } from "@/components/ui/primitives";
import { IMPORT_FIELDS, applyMapping, guessMapping, toCsv, validateRows } from "@/lib/import";
import { findDuplicates, parseUpload, runImport, type ImportSummary } from "@/app/actions/import";

type Step = "upload" | "map" | "preview" | "done";
type Issue = { row: string; status: string; detail: string };

export function ImportWizard() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [dbDups, setDbDups] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const mapped = useMemo(() => applyMapping(rows, mapping), [rows, mapping]);
  const checks = useMemo(() => validateRows(mapped), [mapped]);
  const readyIdx = checks.map((c, i) => (!c.errors.length && !c.duplicateOf && !dbDups[c.row] ? i : -1)).filter((i) => i >= 0);
  const issues: Issue[] = checks.flatMap((c) => [
    ...c.errors.map((e) => ({ row: c.row, status: "invalid", detail: e })),
    ...(c.duplicateOf ? [{ row: c.row, status: "duplicate", detail: `Duplicate of ${c.duplicateOf}` }] : []),
    ...(!c.errors.length && !c.duplicateOf && dbDups[c.row] ? [{ row: c.row, status: "duplicate", detail: `Already exists as ${dbDups[c.row]}` }] : []),
  ]);
  const canContinue = !!mapping.full_name && (!!mapping.email || !!mapping.phone);

  function upload(fd: FormData) {
    setError(null);
    start(async () => {
      const r = await parseUpload(fd);
      if (r.error) { setError(r.error); return; }
      setFileName(r.fileName!); setHeaders(r.headers!); setRows(r.rows!); setMapping(guessMapping(r.headers!));
      setNote(r.truncated ? "Only the first 5,000 rows were read. Import the rest as a second file." : null);
      setStep("map");
    });
  }
  function toPreview() {
    setError(null);
    start(async () => {
      const d = await findDuplicates(mapped);
      if (d.error) { setError(d.error); return; }
      setDbDups(d.dups ?? {}); setStep("preview");
    });
  }
  function doImport() {
    setError(null);
    start(async () => {
      const r = await runImport(fileName, mapping, readyIdx.map((i) => mapped[i]));
      setResult(r); if (r.error) setError(r.error);
      setStep("done"); router.refresh();
    });
  }
  function downloadReport() {
    const all: Issue[] = [...issues, ...(result?.issues ?? []).map((i) => ({ row: i.row, status: i.status, detail: i.detail }))];
    const blob = new Blob([toCsv(all as any, ["row", "status", "detail"])], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `import-report-${fileName}.csv`; a.click();
  }

  return (
    <Card>
      <CardHeader><CardTitle>{{ upload: "1. Upload file", map: "2. Map columns", preview: "3. Preview & validate", done: "4. Result" }[step]}</CardTitle>
        <span className="text-xs text-slate-400">{fileName}</span></CardHeader>
      <CardBody className="space-y-4">
        {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {note && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">{note}</p>}

        {step === "upload" && (
          <form action={upload} className="space-y-3">
            <p className="text-sm text-slate-600">Upload a <b>.csv</b> or <b>.xlsx</b> file (max 5 MB, 5,000 rows). Export from Google Sheets via <i>File → Download</i>. The first row must be column headers.</p>
            <input type="file" name="file" accept=".csv,.xlsx,.txt" required className="block text-sm" />
            <Button type="submit" disabled={pending}>{pending ? "Reading…" : "Upload & continue"}</Button>
          </form>
        )}

        {step === "map" && (<>
          <p className="text-sm text-slate-600">{rows.length} rows found. Match your columns to CRM fields (auto-matched where possible). Full name and email or phone are required.</p>
          <Table><thead><tr><TH>CRM field</TH><TH>Your column</TH><TH>Sample</TH></tr></thead><tbody>
            {IMPORT_FIELDS.map((f) => (
              <tr key={f.key}><TD>{f.label}{f.required && <span className="text-red-500"> *</span>}</TD>
                <TD><Select value={mapping[f.key] ?? ""} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })} aria-label={f.label}>
                  <option value="">— don’t import —</option>{headers.map((h) => <option key={h} value={h}>{h}</option>)}</Select></TD>
                <TD className="max-w-xs truncate text-xs text-slate-400">{mapping[f.key] ? rows.slice(0, 3).map((r) => r[mapping[f.key]]).filter(Boolean).join(" · ") : ""}</TD></tr>
            ))}</tbody></Table>
          {!canContinue && <p className="text-sm text-amber-700">Map Full name and at least one of Email / Phone to continue.</p>}
          <div className="flex gap-2"><Button variant="outline" onClick={() => setStep("upload")}>Back</Button><Button disabled={!canContinue || pending} onClick={toPreview}>{pending ? "Checking duplicates…" : "Preview"}</Button></div>
        </>)}

        {step === "preview" && (<>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[["Rows", rows.length, ""], ["Ready to import", readyIdx.length, "text-green-600"], ["Invalid", checks.filter((c) => c.errors.length).length, "text-red-600"],
              ["Duplicates", checks.filter((c) => c.duplicateOf).length + checks.filter((c) => !c.errors.length && !c.duplicateOf && dbDups[c.row]).length, "text-amber-600"]].map(([l, v, c]) => (
              <div key={String(l)} className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">{l}</p><p className={`text-xl font-semibold ${c}`}>{v}</p></div>))}
          </div>
          {issues.length > 0 && (<>
            <p className="text-sm font-medium text-slate-700">Rows that will be skipped</p>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200"><Table><thead><tr><TH>Row</TH><TH>Type</TH><TH>Reason</TH></tr></thead><tbody>
              {issues.slice(0, 200).map((i, k) => <tr key={k}><TD>{i.row}</TD><TD><Badge value={i.status === "invalid" ? "failed" : "pending"} label={i.status} /></TD><TD>{i.detail}</TD></tr>)}</tbody></Table></div>
          </>)}
          <p className="text-sm font-medium text-slate-700">Sample of rows to import</p>
          <Table><thead><tr><TH>Row</TH><TH>Name</TH><TH>Email</TH><TH>Phone</TH><TH>Course</TH><TH>Source</TH></tr></thead><tbody>
            {readyIdx.slice(0, 8).map((i) => <tr key={i}><TD>{mapped[i]._row}</TD><TD>{mapped[i].full_name}</TD><TD>{mapped[i].email}</TD><TD>{mapped[i].phone}</TD><TD>{mapped[i].service}</TD><TD>{mapped[i].source}</TD></tr>)}</tbody></Table>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setStep("map")}>Back</Button>
            {issues.length > 0 && <Button variant="outline" onClick={downloadReport}>Download skipped-rows report</Button>}
            <Button disabled={!readyIdx.length || pending} onClick={doImport}>{pending ? "Importing…" : `Import ${readyIdx.length} lead${readyIdx.length === 1 ? "" : "s"}`}</Button>
          </div>
        </>)}

        {step === "done" && result && (<>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Imported</p><p className="text-xl font-semibold text-green-600">{result.created ?? 0}</p></div>
            <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Duplicates skipped</p><p className="text-xl font-semibold text-amber-600">{(result.duplicates ?? 0) + checks.filter((c) => c.duplicateOf || (!c.errors.length && dbDups[c.row])).length}</p></div>
            <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Errors</p><p className="text-xl font-semibold text-red-600">{(result.errors ?? 0) + checks.filter((c) => c.errors.length).length}</p></div>
          </div>
          {!!result.issues?.length && <ul className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-3 text-sm">{result.issues.slice(0, 100).map((i, k) => <li key={k}>Row {i.row}: {i.detail}</li>)}</ul>}
          <div className="flex gap-2">
            <Button variant="outline" onClick={downloadReport}>Download error report</Button>
            <Link href="/leads" className="inline-flex h-9 items-center rounded-md bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">View leads</Link>
            <Button variant="outline" onClick={() => { setStep("upload"); setResult(null); setRows([]); setError(null); }}>Import another file</Button>
          </div>
        </>)}
      </CardBody>
    </Card>
  );
}
