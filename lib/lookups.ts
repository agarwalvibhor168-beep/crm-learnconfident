import { createClient } from "@/lib/supabase/server";
import type { Lookups } from "@/lib/forms";

export async function getLookups(): Promise<Lookups> {
  const sb = await createClient();
  const [services, sources, employees, campaigns] = await Promise.all([
    sb.from("services").select("id, name, price").eq("is_active", true).order("name"),
    sb.from("lead_sources").select("id, name").eq("is_active", true).order("name"),
    sb.from("profiles").select("id, full_name, role").eq("is_active", true).order("full_name"),
    sb.from("campaigns").select("id, name").order("name"),
  ]);
  return {
    services: (services.data ?? []).map((s: any) => ({ ...s, price: Number(s.price) })),
    sources: sources.data ?? [], employees: employees.data ?? [], campaigns: campaigns.data ?? [],
  };
}
