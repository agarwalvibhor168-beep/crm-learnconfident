"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { LEAD_STATUSES, B2B_STAGES, ROLES } from "@/lib/constants";

const done = (): ActionResult => { revalidatePath("/", "layout"); return {}; };
const isIn = (arr: readonly string[], v: string) => arr.includes(v);

export async function moveLead(id: string, status: string): Promise<ActionResult> {
  await requireProfile();
  if (!isIn(LEAD_STATUSES, status)) return { error: "Invalid status" };
  const sb = await createClient();
  const { data, error } = await sb.from("leads").update({ status }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can't move this lead." };
  return done();
}

export async function moveDeal(id: string, stage: string): Promise<ActionResult> {
  await requireProfile();
  if (!isIn(B2B_STAGES, stage)) return { error: "Invalid stage" };
  const sb = await createClient();
  const { data, error } = await sb.from("deals").update({ stage }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can't move this deal." };
  return done();
}

export async function bulkAssign(ids: string[], userId: string | null): Promise<ActionResult> {
  await requireProfile();
  if (!ids.length) return { error: "Select at least one lead" };
  const sb = await createClient();
  const { data, error } = await sb.from("leads").update({ assigned_to: userId || null }).in("id", ids).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Only managers can assign leads." };
  revalidatePath("/", "layout");
  return { message: `${data.length} lead(s) updated` };
}

export async function bulkStatus(ids: string[], status: string): Promise<ActionResult> {
  await requireProfile();
  if (!ids.length) return { error: "Select at least one lead" };
  if (!isIn(LEAD_STATUSES, status)) return { error: "Invalid status" };
  const sb = await createClient();
  const { data, error } = await sb.from("leads").update({ status }).in("id", ids).select("id");
  if (error) return { error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { message: `${data?.length ?? 0} lead(s) updated` };
}

export async function setTaskStatus(id: string, status: "open" | "done" | "cancelled"): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.from("tasks").update({ status }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can't update this task." };
  return done();
}

export async function markPaymentPaid(id: string): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.from("payments").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Only finance/admin can record payments." };
  return done();
}

export async function setConsultationStatus(id: string, status: string): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.from("consultations").update({ status }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can't update this consultation." };
  return done();
}

export async function setRegistrationStatus(id: string, status: string): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { error } = await sb.from("webinar_registrations").update({ status }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  return done();
}

export async function markNotificationsRead(): Promise<ActionResult> {
  const me = await requireProfile();
  const sb = await createClient();
  const { error } = await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", me.id).is("read_at", null);
  if (error) return { error: friendlyError(error) };
  return done();
}

export async function deleteLead(id: string): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.from("leads").delete().eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Only admins can delete leads." };
  return done();
}

export async function toggleSource(id: string, active: boolean): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.from("lead_sources").update({ is_active: active }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Admins only." };
  return done();
}

export async function runAutomationsNow(): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.rpc("run_automations");
  if (error) return { error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { message: Object.entries(data as Record<string, number>).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ") };
}

export async function setAutoAssign(enabled: boolean): Promise<ActionResult> {
  await requireProfile();
  const sb = await createClient();
  const { data, error } = await sb.from("app_settings").upsert({ key: "auto_assign_enabled", value: enabled, updated_at: new Date().toISOString() }).select("key");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Admins only." };
  return done();
}

export async function setEmployeeActive(id: string, active: boolean): Promise<ActionResult> {
  const me = await requireProfile();
  if (id === me.id && !active) return { error: "You can't deactivate yourself." };
  const sb = await createClient();
  const { data, error } = await sb.from("profiles").update({ is_active: active }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Admins only." };
  return done();
}

export async function setEmployeeRole(id: string, role: string): Promise<ActionResult> {
  const me = await requireProfile();
  if (!isIn(ROLES, role)) return { error: "Invalid role" };
  if (id === me.id) return { error: "You can't change your own role." };
  const sb = await createClient();
  const { data, error } = await sb.from("profiles").update({ role }).eq("id", id).select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Admins only." };
  return done();
}
