"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonProps } from "@/components/ui/primitives";
import type { ActionResult } from "@/lib/errors";

export function ActionButton({ action, children, confirm, variant = "outline", size = "sm", className }: {
  action: () => Promise<ActionResult | void>; children: ReactNode; confirm?: string;
} & Pick<ButtonProps, "variant" | "size" | "className">) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button variant={variant} size={size} className={className} disabled={pending} type="button" onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        setErr(null); setMsg(null);
        start(async () => {
          const r = await action();
          if (r && r.error) setErr(r.error); else if (r && r.message) setMsg(r.message);
          router.refresh();
        });
      }}>{pending ? "…" : children}</Button>
      {err && <span role="alert" className="text-xs text-red-600">{err}</span>}
      {msg && <span role="status" className="max-w-xs text-xs text-green-700">{msg}</span>}
    </span>
  );
}
