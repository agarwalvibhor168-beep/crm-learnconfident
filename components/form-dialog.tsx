"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Modal } from "@/components/ui/dialog";
import { Button, Input, Select, Textarea, Label, type ButtonProps } from "@/components/ui/primitives";
import { SCHEMAS, type EntityKey } from "@/lib/schemas";
import type { Field } from "@/lib/forms";
import { saveEntity } from "@/app/actions/entities";
import type { ActionResult } from "@/lib/errors";

type Props = {
  entity: EntityKey; id?: string; title: string; trigger: ReactNode; fields: Field[];
  initial?: Record<string, any>; hidden?: Record<string, any>;
  variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; wide?: boolean;
  /** custom server action instead of saveEntity (e.g. createEmployee) */
  action?: (values: Record<string, unknown>) => Promise<ActionResult>;
  submitLabel?: string;
};

export function FormDialog({ entity, id, title, trigger, fields, initial = {}, hidden = {}, variant = "primary", size = "md", wide, action, submitLabel }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const defaults: Record<string, any> = {};
  for (const f of fields) {
    const v = initial[f.name];
    defaults[f.name] = f.type === "checkbox" ? Boolean(v ?? (f.name === "is_active")) : v ?? (f.type === "select" ? f.options?.[0]?.value ?? "" : "");
  }
  const { register, handleSubmit, reset, formState: { errors } } = useForm<Record<string, any>>({
    resolver: zodResolver(SCHEMAS[entity] as any), defaultValues: defaults,
  });

  const onSubmit = handleSubmit((values) => {
    setError(null); setMessage(null);
    start(async () => {
      const payload = { ...values, ...hidden };
      const res = action ? await action(payload) : await saveEntity(entity, id ?? null, payload);
      if (res.error) { setError(res.error); return; }
      if (res.message) { setMessage(res.message); } else { setOpen(false); }
      if (!id) reset(defaults);
      router.refresh();
    });
  });

  return (
    <>
      <Button variant={variant} size={size} type="button" onClick={() => { setError(null); setMessage(null); reset(defaults); setOpen(true); }}>{trigger}</Button>
      <Modal open={open} onOpenChange={setOpen} title={title} wide={wide}>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.name} className={f.span === 2 || f.type === "textarea" ? "sm:col-span-2" : ""}>
                {f.type === "checkbox" ? (
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300" {...register(f.name)} /> {f.label}
                  </label>
                ) : (
                  <>
                    <Label htmlFor={`f-${f.name}`}>{f.label}{f.required && <span className="text-red-500"> *</span>}</Label>
                    {f.type === "select" ? (
                      <Select id={`f-${f.name}`} {...register(f.name)}>
                        {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </Select>
                    ) : f.type === "textarea" ? (
                      <Textarea id={`f-${f.name}`} {...register(f.name)} />
                    ) : (
                      <Input id={`f-${f.name}`} placeholder={f.placeholder}
                        type={f.type === "datetime" ? "datetime-local" : f.type}
                        step={f.type === "number" ? "any" : undefined} {...register(f.name)} />
                    )}
                  </>
                )}
                {f.help && <p className="mt-1 text-xs text-slate-400">{f.help}</p>}
                {errors[f.name] && <p className="mt-1 text-xs text-red-600">{String(errors[f.name]?.message)}</p>}
              </div>
            ))}
          </div>
          {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="rounded-md bg-green-50 p-2 text-sm text-green-800 break-words">{message}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{message ? "Close" : "Cancel"}</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel ?? (id ? "Save changes" : "Create")}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
