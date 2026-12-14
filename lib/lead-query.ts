import { safeSearch } from "./utils";

export type LeadParams = Record<string, string | undefined>;
export const SORTABLE = ["created_at", "full_name", "status", "priority", "next_follow_up_at", "last_contacted_at", "lead_code"] as const;

/** Applies the shared lead filters/sorting to a query on the `lead_details` view. */
export function applyLeadFilters(q: any, p: LeadParams, meId: string) {
  const term = p.q ? safeSearch(p.q) : "";
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,lead_code.ilike.%${term}%,college_or_company.ilike.%${term}%`);
  if (p.status) q = q.eq("status", p.status);
  if (p.priority) q = q.eq("priority", p.priority);
  if (p.category) q = q.eq("category", p.category);
  if (p.source) q = q.eq("source_id", p.source);
  if (p.assigned === "unassigned") q = q.is("assigned_to", null);
  else if (p.assigned === "me") q = q.eq("assigned_to", meId);
  else if (p.assigned) q = q.eq("assigned_to", p.assigned);
  if (p.followup === "overdue") q = q.lt("next_follow_up_at", new Date().toISOString()).not("status", "in", "(converted,lost)");
  const sort = (SORTABLE as readonly string[]).includes(p.sort ?? "") ? p.sort! : "created_at";
  return q.order(sort, { ascending: (p.dir ?? "desc") === "asc", nullsFirst: false });
}
