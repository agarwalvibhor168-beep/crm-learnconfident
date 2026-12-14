import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/rbac";

export type Profile = { id: string; full_name: string; email: string; role: AppRole; is_active: boolean };

/** Returns the signed-in, ACTIVE employee profile or redirects to /login. Use at the top of every protected layout/page. */
export async function requireProfile(): Promise<Profile> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles").select("id, full_name, email, role, is_active").eq("id", user.id).single();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    redirect("/login?error=inactive");
  }
  return profile as Profile;
}
