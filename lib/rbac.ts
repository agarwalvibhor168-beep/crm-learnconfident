// UI-level gating only (which nav items / buttons to show).
// The real enforcement is Postgres RLS — this file must never be the only protection.
export type AppRole =
  | "super_admin" | "business_admin" | "sales_manager" | "sales_executive"
  | "marketing_manager" | "marketing_executive" | "partnership_manager"
  | "career_consultant" | "finance_executive";

export type ModuleKey =
  | "dashboard" | "leads" | "students" | "colleges" | "corporates" | "pipeline_b2c" | "pipeline_b2b"
  | "tasks" | "campaigns" | "webinars" | "consultations" | "services" | "payments"
  | "employees" | "reports" | "settings";

const ADMINS: AppRole[] = ["super_admin", "business_admin"];

export const MODULE_ACCESS: Record<ModuleKey, AppRole[]> = {
  dashboard:     [...ADMINS, "sales_manager", "sales_executive", "marketing_manager", "marketing_executive", "partnership_manager", "career_consultant", "finance_executive"],
  leads:         [...ADMINS, "sales_manager", "sales_executive", "marketing_manager", "marketing_executive", "career_consultant", "finance_executive"],
  students:      [...ADMINS, "sales_manager", "sales_executive", "career_consultant", "finance_executive"],
  colleges:      [...ADMINS, "partnership_manager", "sales_manager", "marketing_manager"],
  corporates:    [...ADMINS, "partnership_manager", "sales_manager", "marketing_manager"],
  pipeline_b2c:  [...ADMINS, "sales_manager", "sales_executive", "career_consultant"],
  pipeline_b2b:  [...ADMINS, "partnership_manager", "sales_manager"],
  tasks:         [...ADMINS, "sales_manager", "sales_executive", "marketing_manager", "marketing_executive", "partnership_manager", "career_consultant", "finance_executive"],
  campaigns:     [...ADMINS, "marketing_manager", "marketing_executive", "sales_manager"],
  webinars:      [...ADMINS, "marketing_manager", "marketing_executive", "sales_manager", "career_consultant"],
  consultations: [...ADMINS, "sales_manager", "sales_executive", "career_consultant"],
  services:      [...ADMINS, "sales_manager", "sales_executive", "marketing_manager", "finance_executive"],
  payments:      [...ADMINS, "finance_executive", "sales_manager", "sales_executive"],
  employees:     [...ADMINS, "sales_manager"],
  reports:       [...ADMINS, "sales_manager", "marketing_manager", "partnership_manager", "finance_executive"],
  settings:      [...ADMINS],
};

export const canAccess = (role: AppRole | null | undefined, m: ModuleKey) =>
  !!role && MODULE_ACCESS[m].includes(role);
