import { describe, expect, it } from "vitest";
import { applyMapping, guessMapping, toCsv, validateRows } from "@/lib/import";
import { normalizePhone, fromInputDateTime, toInputDateTime } from "@/lib/utils";
import { canAccess } from "@/lib/rbac";
import { leadCreateSchema, paymentSchema } from "@/lib/schemas";

describe("guessMapping", () => {
  it("matches common Google Form headers", () => {
    const m = guessMapping(["Timestamp", "Full Name", "Email Address", "Mobile Number", "College Name", "Passing Year", "Interested Course", "How did you hear about us"]);
    expect(m.full_name).toBe("Full Name"); expect(m.email).toBe("Email Address"); expect(m.phone).toBe("Mobile Number");
    expect(m.college_or_company).toBe("College Name"); expect(m.graduation_year).toBe("Passing Year");
    expect(m.service).toBe("Interested Course"); expect(m.source).toBe("How did you hear about us");
  });
  it("never maps one column twice", () => {
    const m = guessMapping(["name", "contact"]);
    expect(new Set(Object.values(m).filter(Boolean)).size).toBe(Object.values(m).filter(Boolean).length);
  });
});

describe("validateRows", () => {
  const rows = applyMapping([
    { n: "A", e: "a@x.com", p: "98765 43210" },
    { n: "A again", e: "A@X.com", p: "" },            // dup email (case)
    { n: "B", e: "", p: "+91 98765-43210" },          // dup phone (format)
    { n: "", e: "c@x.com", p: "" },                   // no name
    { n: "D", e: "not-an-email", p: "" },             // bad email
    { n: "E", e: "", p: "" },                         // no contact
    { n: "F", e: "f@x.com", p: "123" },               // bad phone
  ], { full_name: "n", email: "e", phone: "p" });
  const c = validateRows(rows);
  it("flags in-file duplicates by normalised email/phone", () => { expect(c[1].duplicateOf).toContain("row 2"); expect(c[2].duplicateOf).toContain("row 2"); });
  it("flags invalid rows", () => { expect(c[0].errors).toEqual([]); for (const i of [3, 4, 5, 6]) expect(c[i].errors.length).toBeGreaterThan(0); });
  it("uses sheet row numbers (header = row 1)", () => { expect(rows[0]._row).toBe("2"); });
});

describe("helpers", () => {
  it("normalises phones", () => { expect(normalizePhone("+91 98765-43210")).toBe("919876543210"); expect(normalizePhone("09876543210")).toBe("919876543210"); expect(normalizePhone("")).toBeNull(); });
  it("neutralises CSV formula injection and escapes", () => {
    const csv = toCsv([{ a: "=HYPERLINK(\"x\")", b: "hello, world" }]);
    expect(csv.split("\n")[1]).toBe("\"'=HYPERLINK(\"\"x\"\")\",\"hello, world\"");
  });
  it("round-trips IST datetime-local values", () => {
    const iso = fromInputDateTime("2026-12-12T10:30"); expect(iso).toBe("2026-12-12T10:30:00+05:30"); expect(toInputDateTime(iso)).toBe("2026-12-12T10:30");
  });
});

describe("rbac", () => {
  it("limits modules by role", () => {
    expect(canAccess("sales_executive", "payments")).toBe(true); expect(canAccess("sales_executive", "employees")).toBe(false);
    expect(canAccess("partnership_manager", "leads")).toBe(false); expect(canAccess("finance_executive", "settings")).toBe(false);
    expect(canAccess("super_admin", "settings")).toBe(true); expect(canAccess(null, "dashboard")).toBe(false);
  });
});

describe("schemas", () => {
  it("lead needs email or phone, validates formats, blanks become null", () => {
    expect(leadCreateSchema.safeParse({ full_name: "A", category: "student", priority: "medium" }).success).toBe(false);
    const ok = leadCreateSchema.safeParse({ full_name: "A", email: "a@b.co", phone: "", city: "", category: "student", priority: "medium", graduation_year: "2026" });
    expect(ok.success).toBe(true); if (ok.success) { expect(ok.data.phone).toBeNull(); expect(ok.data.city).toBeNull(); expect(ok.data.graduation_year).toBe(2026); }
    expect(leadCreateSchema.safeParse({ full_name: "A", email: "bad", category: "student", priority: "medium" }).success).toBe(false);
  });
  it("payment amount must be positive", () => {
    const base = { enrollment_id: "00000000-0000-0000-0000-000000000001", status: "paid" };
    expect(paymentSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, amount: "500" }).success).toBe(true);
  });
});
