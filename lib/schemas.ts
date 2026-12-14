import { z } from "zod";
import { fromInputDateTime } from "./utils";
import {
  LEAD_STATUSES, B2B_STAGES, PRIORITIES, CATEGORIES, CONTACT_TYPES, DEAL_TYPES, SERVICE_TYPES, ACTIVITY_TYPES,
  CAMPAIGN_STATUSES, WEBINAR_STATUSES, CONSULT_STATUSES, PAYMENT_STATUSES, ROLES,
} from "./constants";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const req = (label: string) => z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`);
const text = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : null));
const email = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : null))
  .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email");
const phone = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : null))
  .refine((v) => v === null || (v.replace(/\D/g, "").length >= 10 && v.replace(/\D/g, "").length <= 15), "Enter a valid phone number");
const uuid = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : null))
  .refine((v) => v === null || UUID_RE.test(v), "Invalid selection");
const reqUuid = (label: string) => z.string({ error: `${label} is required` }).regex(UUID_RE, `${label} is required`);
const num = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number({ error: "Enter a number" }).nonnegative("Must be 0 or more").nullable());
const posNum = z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number({ error: "Enter an amount" }).positive("Must be more than 0"));
const date = z.string().optional().transform((v) => (v ? v : null));
const datetime = z.string().optional().transform((v) => (v ? fromInputDateTime(v) : null));
const reqDatetime = (label: string) => z.string({ error: `${label} is required` }).min(1, `${label} is required`).transform(fromInputDateTime);
const en = <T extends readonly [string, ...string[]]>(a: T) => z.enum(a);

export const leadCreateSchema = z.object({
  full_name: req("Full name"), email, phone, city: text, state: text, college_or_company: text, qualification: text,
  graduation_year: num, category: en(CATEGORIES), service: text, source: text, assigned_to: uuid,
  priority: en(PRIORITIES), next_follow_up_at: datetime, notes: text, consent: z.boolean().optional(),
}).refine((v) => v.email || v.phone, { message: "Provide an email or a phone number", path: ["email"] });

export const leadUpdateSchema = z.object({
  full_name: req("Full name"), email, phone, city: text, state: text, college_or_company: text, qualification: text,
  graduation_year: num, category: en(CATEGORIES), service_id: uuid, source_id: uuid, assigned_to: uuid,
  status: en(LEAD_STATUSES), priority: en(PRIORITIES), next_follow_up_at: datetime, notes: text,
}).refine((v) => v.email || v.phone, { message: "Provide an email or a phone number", path: ["email"] });

export const organizationSchema = z.object({ org_type: en(["college", "corporate"]), name: req("Name"), city: text, state: text, website: text, notes: text });
export const contactSchema = z.object({
  contact_type: en(CONTACT_TYPES), full_name: req("Name"), email, phone, organization_id: uuid, designation: text, department: text,
}).refine((v) => v.email || v.phone, { message: "Provide an email or a phone number", path: ["email"] });
export const dealSchema = z.object({
  title: req("Title"), deal_type: en(DEAL_TYPES), organization_id: reqUuid("Organization"), contact_id: uuid, owner_id: uuid,
  stage: en(B2B_STAGES), value: num, expected_close: date, next_follow_up_at: datetime, notes: text,
});
export const taskSchema = z.object({
  title: req("Title"), description: text, due_at: datetime, priority: en(PRIORITIES), assigned_to: uuid, lead_id: uuid, deal_id: uuid,
});
export const campaignSchema = z.object({
  name: req("Name"), channel: text, status: en(CAMPAIGN_STATUSES), start_date: date, end_date: date, budget: num, owner_id: uuid, notes: text,
});
export const webinarSchema = z.object({
  title: req("Title"), scheduled_at: reqDatetime("Date and time"), duration_minutes: num, host_id: uuid, campaign_id: uuid,
  capacity: num, join_url: text, status: en(WEBINAR_STATUSES),
});
export const consultationSchema = z.object({
  lead_id: reqUuid("Lead"), consultant_id: uuid, scheduled_at: reqDatetime("Date and time"),
  duration_minutes: z.preprocess((v) => (v === "" || v == null ? 30 : Number(v)), z.number().int().positive()),
  status: en(CONSULT_STATUSES), meeting_url: text, outcome_notes: text,
});
export const enrollmentSchema = z.object({ lead_id: reqUuid("Lead"), service_id: reqUuid("Service"), fee_agreed: posNum });
export const paymentSchema = z.object({
  enrollment_id: reqUuid("Enrollment"), amount: posNum, status: en(PAYMENT_STATUSES), method: text, reference: text,
  due_date: date, paid_at: datetime,
});
export const serviceSchema = z.object({
  name: req("Name"), service_type: en(SERVICE_TYPES), price: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().nonnegative()),
  duration_text: text, description: text, is_active: z.boolean().optional().transform((v) => v ?? false),
});
export const leadSourceSchema = z.object({ name: req("Name"), is_active: z.boolean().optional().transform((v) => v ?? false) });
export const activitySchema = z.object({
  activity_type: en(ACTIVITY_TYPES), subject: text, body: text, outcome: text, lead_id: uuid, deal_id: uuid,
});
export const employeeSchema = z.object({
  full_name: req("Name"), email: z.string().trim().email("Enter a valid email"), role: en(ROLES),
});
export const webinarRegistrationSchema = z.object({
  webinar_id: reqUuid("Webinar"), full_name: req("Full name"), email, phone, consent: z.boolean().optional(),
}).refine((v) => v.email || v.phone, { message: "Provide an email or a phone number", path: ["email"] });

export const SCHEMAS = {
  lead_create: leadCreateSchema, lead_update: leadUpdateSchema, organization: organizationSchema, contact: contactSchema,
  deal: dealSchema, task: taskSchema, campaign: campaignSchema, webinar: webinarSchema, consultation: consultationSchema,
  enrollment: enrollmentSchema, payment: paymentSchema, service: serviceSchema, lead_source: leadSourceSchema,
  activity: activitySchema, employee: employeeSchema, webinar_registration: webinarRegistrationSchema,
} as const;
export type EntityKey = keyof typeof SCHEMAS;
