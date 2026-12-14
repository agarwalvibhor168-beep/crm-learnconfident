"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/primitives";
import { humanize } from "@/lib/utils";
import type { ActionResult } from "@/lib/errors";

export function StatusSelect({ id, value, options, action }: { id: string; value: string; options: readonly string[]; action: (id: string, v: string) => Promise<ActionResult> }) {
  const router = useRouter();
  const [v, setV] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Select value={v} disabled={pending} aria-label="Status" className="h-8 w-52 py-1" onChange={(e) => {
        const next = e.target.value; const prev = v; setV(next); setErr(null);
        start(async () => { const r = await action(id, next); if (r.error) { setV(prev); setErr(r.error); } else router.refresh(); });
      }}>{options.map((o) => <option key={o} value={o}>{humanize(o)}</option>)}</Select>
      {err && <p role="alert" className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}
