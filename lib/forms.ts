import { opts, CATEGORIES, PRIORITIES, LEAD_STATUSES, CONTACT_TYPES, DEAL_TYPES, B2B_STAGES, ACTIVITY_TYPES, CAMPAIGN_STATUSES,
  WEBINAR_STATUSES, CONSULT_STATUSES, PAYMENT_STATUSES, SERVICE_TYPES, ROLES } from "./constants";

export type Option = { value: string; label: string };
export type Field = {
  name: string; label: string; required?: boolean; span?: 2;
  type: "text" | "email" | "tel" | "number" | "date" | "datetime" | "textarea" | "select" | "checkbox";
  options?: Option[]; placeholder?: string; help?: string;
};
export type Lookups = {
  services: { id: string; name: string; price: number }[];
  sources: { id: string; name: string }[];
  employees: { id: string; full_name: string; role: string }[];
  campaigns: { id: string; name: string }[];
};

const withBlank = (o: Option[], label = "— None —"): Option[] => [{ value: "", label }, ...o];
export const empOptions = (lk: Lookups, roles?: string[]) =>
  withBlank(lk.employees.filter((e) => !roles || roles.includes(e.role)).map((e) => ({ value: e.id, label: e.full_name })), "— Unassigned —");

export const leadCreateFields = (lk: Lookups): Field[] => [
  { name: "full_name", label: "Full name", type: "text", required: true },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", type: "tel", help: "Email or phone is required" },
  { name: "city", label: "City", type: "text" },
  { name: "state", label: "State", type: "text" },
  { name: "college_or_company", label: "College / company", type: "text" },
  { name: "qualification", label: "Qualification", type: "text" },
  { name: "graduation_year", label: "Graduation year", type: "number" },
  { name: "category", label: "Category", type: "select", options: opts(CATEGORIES) },
  { name: "service", label: "Interested course / service", type: "select", options: withBlank(lk.services.map((s) => ({ value: s.name, label: s.name }))) },
  { name: "source", label: "Lead source", type: "select", options: withBlank(lk.sources.map((s) => ({ value: s.name, label: s.name }))) },
  { name: "assigned_to", label: "Assign to", type: "select", options: empOptions(lk, ["sales_executive", "sales_manager", "career_consultant"]), help: "Leave blank to auto-assign (if enabled) — only managers can assign to others" },
  { name: "priority", label: "Priority", type: "select", options: opts(PRIORITIES) },
  { name: "next_follow_up_at", label: "Next follow-up", type: "datetime" },
  { name: "notes", label: "Notes", type: "textarea", span: 2 },
  { name: "consent", label: "Student agreed to be contacted by email / WhatsApp", type: "checkbox", span: 2 },
];

export const leadUpdateFields = (lk: Lookups, canAssign: boolean): Field[] => [
  { name: "full_name", label: "Full name", type: "text", required: true },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "city", label: "City", type: "text" },
  { name: "state", label: "State", type: "text" },
  { name: "college_or_company", label: "College / company", type: "text" },
  { name: "qualification", label: "Qualification", type: "text" },
  { name: "graduation_year", label: "Graduation year", type: "number" },
  { name: "category", label: "Category", type: "select", options: opts(CATEGORIES) },
  { name: "service_id", label: "Interested course / service", type: "select", options: withBlank(lk.services.map((s) => ({ value: s.id, label: s.name }))) },
  { name: "source_id", label: "Lead source", type: "select", options: withBlank(lk.sources.map((s) => ({ value: s.id, label: s.name }))) },
  ...(canAssign ? [{ name: "assigned_to", label: "Assigned to", type: "select" as const, options: empOptions(lk) }] : []),
  { name: "status", label: "Status", type: "select", options: opts(LEAD_STATUSES) },
  { name: "priority", label: "Priority", type: "select", options: opts(PRIORITIES) },
  { name: "next_follow_up_at", label: "Next follow-up", type: "datetime" },
  { name: "notes", label: "Notes", type: "textarea", span: 2 },
];

export const organizationFields = (orgType?: "college" | "corporate"): Field[] => [
  ...(orgType ? [] : [{ name: "org_type", label: "Type", type: "select" as const, options: opts(["college", "corporate"]) }]),
  { name: "name", label: "Name", type: "text", required: true },
  { name: "city", label: "City", type: "text" },
  { name: "state", label: "State", type: "text" },
  { name: "website", label: "Website", type: "text" },
  { name: "notes", label: "Notes", type: "textarea", span: 2 },
];

export const contactFields: Field[] = [
  { name: "contact_type", label: "Role", type: "select", options: opts(CONTACT_TYPES) },
  { name: "full_name", label: "Full name", type: "text", required: true },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "designation", label: "Designation", type: "text" },
  { name: "department", label: "Department", type: "text" },
];

export const dealFields = (lk: Lookups, orgs: Option[], contacts?: Option[]): Field[] => [
  { name: "title", label: "Title", type: "text", required: true, span: 2 },
  { name: "organization_id", label: "Organization", type: "select", required: true, options: orgs },
  { name: "deal_type", label: "Type", type: "select", options: opts(DEAL_TYPES) },
  ...(contacts ? [{ name: "contact_id", label: "Primary contact", type: "select" as const, options: withBlank(contacts) }] : []),
  { name: "owner_id", label: "Owner", type: "select", options: empOptions(lk, ["partnership_manager", "sales_manager", "business_admin", "super_admin"]) },
  { name: "stage", label: "Stage", type: "select", options: opts(B2B_STAGES) },
  { name: "value", label: "Expected value (INR)", type: "number" },
  { name: "expected_close", label: "Expected close", type: "date" },
  { name: "next_follow_up_at", label: "Next follow-up", type: "datetime" },
  { name: "notes", label: "Notes", type: "textarea", span: 2 },
];

export const taskFields = (lk: Lookups): Field[] => [
  { name: "title", label: "Task", type: "text", required: true, span: 2 },
  { name: "description", label: "Details", type: "textarea", span: 2 },
  { name: "due_at", label: "Due", type: "datetime" },
  { name: "priority", label: "Priority", type: "select", options: opts(PRIORITIES) },
  { name: "assigned_to", label: "Assign to", type: "select", options: empOptions(lk) },
];

export const activityFields: Field[] = [
  { name: "activity_type", label: "Type", type: "select", options: opts(ACTIVITY_TYPES) },
  { name: "subject", label: "Subject", type: "text" },
  { name: "body", label: "Notes", type: "textarea", span: 2 },
  { name: "outcome", label: "Outcome", type: "text", span: 2 },
];

export const campaignFields = (lk: Lookups): Field[] => [
  { name: "name", label: "Campaign name", type: "text", required: true, span: 2 },
  { name: "channel", label: "Channel", type: "text", placeholder: "Instagram, Email, WhatsApp…" },
  { name: "status", label: "Status", type: "select", options: opts(CAMPAIGN_STATUSES) },
  { name: "start_date", label: "Start date", type: "date" },
  { name: "end_date", label: "End date", type: "date" },
  { name: "budget", label: "Budget (INR)", type: "number" },
  { name: "owner_id", label: "Owner", type: "select", options: empOptions(lk, ["marketing_manager", "marketing_executive"]) },
  { name: "notes", label: "Notes", type: "textarea", span: 2 },
];

export const webinarFields = (lk: Lookups): Field[] => [
  { name: "title", label: "Title", type: "text", required: true, span: 2 },
  { name: "scheduled_at", label: "Date & time (IST)", type: "datetime", required: true },
  { name: "duration_minutes", label: "Duration (minutes)", type: "number" },
  { name: "host_id", label: "Host", type: "select", options: empOptions(lk) },
  { name: "campaign_id", label: "Campaign", type: "select", options: withBlank(lk.campaigns.map((c) => ({ value: c.id, label: c.name }))) },
  { name: "capacity", label: "Capacity", type: "number" },
  { name: "join_url", label: "Join link", type: "text" },
  { name: "status", label: "Status", type: "select", options: opts(WEBINAR_STATUSES) },
];

export const webinarRegistrationFields: Field[] = [
  { name: "full_name", label: "Full name", type: "text", required: true },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "consent", label: "Agreed to receive webinar emails / WhatsApp", type: "checkbox", span: 2 },
];

export const consultationFields = (lk: Lookups, leads?: Option[]): Field[] => [
  ...(leads ? [{ name: "lead_id", label: "Lead", type: "select" as const, required: true, options: withBlank(leads, "Select a lead"), span: 2 as const }] : []),
  { name: "consultant_id", label: "Consultant", type: "select", options: empOptions(lk, ["career_consultant"]) },
  { name: "scheduled_at", label: "Date & time (IST)", type: "datetime", required: true },
  { name: "duration_minutes", label: "Duration (minutes)", type: "number" },
  { name: "status", label: "Status", type: "select", options: opts(CONSULT_STATUSES) },
  { name: "meeting_url", label: "Meeting link", type: "text", span: 2 },
  { name: "outcome_notes", label: "Outcome notes", type: "textarea", span: 2 },
];

export const enrollmentFields = (lk: Lookups): Field[] => [
  { name: "service_id", label: "Course / service", type: "select", required: true, options: withBlank(lk.services.map((s) => ({ value: s.id, label: `${s.name} (₹${s.price})` })), "Select") },
  { name: "fee_agreed", label: "Agreed fee (INR)", type: "number", required: true },
];

export const paymentFields = (enrollments: Option[]): Field[] => [
  { name: "enrollment_id", label: "Enrollment", type: "select", required: true, options: withBlank(enrollments, "Select enrollment"), span: 2 },
  { name: "amount", label: "Amount (INR)", type: "number", required: true },
  { name: "status", label: "Status", type: "select", options: opts(PAYMENT_STATUSES) },
  { name: "method", label: "Method", type: "text", placeholder: "UPI, card, bank transfer…" },
  { name: "reference", label: "Reference / txn ID", type: "text" },
  { name: "due_date", label: "Due date", type: "date" },
  { name: "paid_at", label: "Paid at", type: "datetime", help: "Required when status is Paid" },
];

export const serviceFields: Field[] = [
  { name: "name", label: "Name", type: "text", required: true, span: 2 },
  { name: "service_type", label: "Type", type: "select", options: opts(SERVICE_TYPES) },
  { name: "price", label: "Price (INR)", type: "number" },
  { name: "duration_text", label: "Duration", type: "text", placeholder: "4 months" },
  { name: "description", label: "Description", type: "textarea", span: 2 },
  { name: "is_active", label: "Active (available to sell)", type: "checkbox", span: 2 },
];

export const sourceFields: Field[] = [
  { name: "name", label: "Source name", type: "text", required: true },
  { name: "is_active", label: "Active", type: "checkbox" },
];

export const employeeFields: Field[] = [
  { name: "full_name", label: "Full name", type: "text", required: true },
  { name: "email", label: "Work email", type: "email", required: true },
  { name: "role", label: "Role", type: "select", options: opts(ROLES) },
];
