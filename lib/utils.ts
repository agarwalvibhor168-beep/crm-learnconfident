import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...i: ClassValue[]) => twMerge(clsx(i));

const TZ = "Asia/Kolkata";
export const fmtINR = (n: number | string | null | undefined) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(n ?? 0));
export const fmtDate = (d?: string | null) =>
  d ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: TZ }).format(new Date(d)) : "—";
export const fmtDateTime = (d?: string | null) =>
  d ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(d)) : "—";

/** ISO timestamp → value for <input type="datetime-local"> in IST */
export function toInputDateTime(d?: string | null) {
  if (!d) return "";
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(d)).replace(" ", "T");
}
/** <input type="datetime-local"> value (interpreted as IST) → ISO string with offset */
export const fromInputDateTime = (v: string) => (v.length === 16 ? `${v}:00+05:30` : v);

export const humanize = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const isoDay = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d);

/** Strip characters that would break a PostgREST `or()` filter. */
export const safeSearch = (s: string) => s.replace(/[,()*%\\]/g, " ").trim();

export function normalizePhone(p?: string | null): string | null {
  if (!p) return null;
  const d = p.replace(/\D/g, "");
  if (!d) return null;
  if (d.length === 10) return "91" + d;
  if (d.length === 11 && d.startsWith("0")) return "91" + d.slice(1);
  return d;
}
