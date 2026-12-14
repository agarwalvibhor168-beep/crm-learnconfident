"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { employeeSchema } from "@/lib/schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/errors";

/** Admin-only. Creates the auth user with the service-role key (server only) and activates the profile. */
export async function createEmployee(raw: Record<string, unknown>): Promise<ActionResult> {
  const me = await requireProfile();
  if (me.role !== "super_admin" && me.role !== "business_admin") return { error: "Admins only." };
  const parsed = employeeSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { full_name, email, role } = parsed.data;
  if (role === "super_admin" && me.role !== "super_admin") return { error: "Only a Super Admin can create another Super Admin." };

  let admin;
  try { admin = createAdminClient(); } catch { return { error: "SUPABASE_SERVICE_ROLE_KEY is not configured on the server." }; }

  const tempPassword = randomBytes(9).toString("base64url") + "!1";
  const { data, error } = await admin.auth.admin.createUser({ email, password: tempPassword, email_confirm: true, user_metadata: { full_name } });
  if (error || !data.user) return { error: error?.message ?? "Could not create user" };
  const { error: pErr } = await admin.from("profiles").update({ role, is_active: true, full_name }).eq("id", data.user.id);
  if (pErr) return { error: pErr.message };
  revalidatePath("/", "layout");
  return { message: `Created ${email}. Temporary password (shown once): ${tempPassword} — ask them to change it after first login.` };
}
