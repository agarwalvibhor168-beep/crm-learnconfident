import { normalizePhone } from "./utils";

export type ImportField = { key: string; label: string; required?: boolean; aliases: string[] };
export const IMPORT_FIELDS: ImportField[] = [
  { key: "full_name", label: "Full name", required: true, aliases: ["name", "full name", "student name", "candidate name", "your name", "fullname"] },
  { key: "email", label: "Email", aliases: ["email address", "e-mail", "email id", "mail", "emailid"] },
  { key: "phone", label: "Phone", aliases: ["mobile", "phone number", "mobile number", "contact", "contact number", "whatsapp", "whatsapp number", "mobile no"] },
  { key: "city", label: "City", aliases: ["location", "town"] },
  { key: "state", label: "State", aliases: ["province"] },
  { key: "college_or_company", label: "College / company", aliases: ["college", "company", "organisation", "organization", "institute", "university", "college name", "company name"] },
  { key: "qualification", label: "Qualification", aliases: ["degree", "education", "branch", "course of study", "highest qualification"] },
  { key: "graduation_year", label: "Graduation year", aliases: ["year", "passing year", "batch", "year of passing", "graduation", "pass out year"] },
  { key: "category", label: "Category", aliases: ["type", "lead category", "student type", "profile"] },
  { key: "service", label: "Interested course / service", aliases: ["course", "interested course", "interested in", "program", "programme", "service", "course interested"] },
  { key: "source", label: "Lead source", aliases: ["lead source", "utm_source", "channel", "found us via", "how did you hear about us", "referral source"] },
  { key: "priority", label: "Priority", aliases: [] },
  { key: "status", label: "Status", aliases: ["lead status", "stage"] },
  { key: "notes", label: "Notes", aliases: ["remarks", "message", "comments", "note", "additional info"] },
  { key: "assigned_to_email", label: "Assignee email", aliases: ["assigned to", "owner", "assignee", "counsellor", "counselor"] },
  { key: "consent", label: "Consent (yes/no)", aliases: ["consent", "agree to be contacted", "opt in", "opt-in"] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** field key → source header (or "" when unmapped). Each header is used at most once. */
export function guessMapping(headers: string[]): Record<string, string> {
  const used = new Set<string>();
  const mapping: Record<string, string> = {};
  for (const f of IMPORT_FIELDS) {
    const names = [norm(f.key), norm(f.label), ...f.aliases.map(norm)];
    const hit = headers.find((h) => !used.has(h) && names.includes(norm(h)));
    mapping[f.key] = hit ?? "";
    if (hit) used.add(hit);
  }
  return mapping;
}

export type MappedRow = Record<string, string> & { _row: string };

export function applyMapping(rows: Record<string, string>[], mapping: Record<string, string>): MappedRow[] {
  return rows.map((r, i) => {
    const out: Record<string, string> = { _row: String(i + 2) }; // +2: header is row 1 in the sheet
    for (const f of IMPORT_FIELDS) {
      const h = mapping[f.key];
      if (h) out[f.key] = String(r[h] ?? "").trim();
    }
    return out as MappedRow;
  });
}

export type RowCheck = { row: string; errors: string[]; duplicateOf?: string };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Validation + in-file duplicate detection (DB duplicates are checked separately via RPC). */
export function validateRows(rows: MappedRow[]): RowCheck[] {
  const seenEmail = new Map<string, string>();
  const seenPhone = new Map<string, string>();
  return rows.map((r) => {
    const errors: string[] = [];
    if (!r.full_name) errors.push("Full name is required");
    const email = (r.email ?? "").toLowerCase();
    const phone = normalizePhone(r.phone);
    if (!email && !phone) errors.push("Email or phone is required");
    if (email && !EMAIL_RE.test(email)) errors.push(`Invalid email: ${r.email}`);
    if (r.phone && (!phone || phone.length < 10 || phone.length > 15)) errors.push(`Invalid phone: ${r.phone}`);
    if (r.graduation_year && !/^\d{4}$/.test(r.graduation_year)) errors.push(`Invalid graduation year: ${r.graduation_year}`);
    let duplicateOf: string | undefined;
    if (!errors.length) {
      const e = email ? seenEmail.get(email) : undefined;
      const p = phone ? seenPhone.get(phone) : undefined;
      duplicateOf = e ?? p;
      if (email && !seenEmail.has(email)) seenEmail.set(email, r._row);
      if (phone && !seenPhone.has(phone)) seenPhone.set(phone, r._row);
    }
    return { row: r._row, errors, duplicateOf: duplicateOf ? `row ${duplicateOf} in this file` : undefined };
  });
}

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  if (!rows.length) return "";
  const cols = columns ?? Object.keys(rows[0]);
  const esc = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}
