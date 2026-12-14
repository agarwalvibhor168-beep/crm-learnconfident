import { humanize } from "./utils";

export const LEAD_STATUSES = ["new","contacted","qualified","interested","consultation_scheduled","payment_pending","converted","lost","nurture"] as const;
export const B2B_STAGES = ["target_identified","contact_identified","outreach_initiated","meeting_scheduled","proposal_shared","negotiation","partnership_won","lost","on_hold"] as const;
export const PRIORITIES = ["low","medium","high","urgent"] as const;
export const CATEGORIES = ["student","fresher","working_professional","other"] as const;
export const CONTACT_TYPES = ["placement_officer","faculty","hr","other"] as const;
export const DEAL_TYPES = ["workshop","training_program","placement_partnership","curriculum_partnership","corporate_training","other"] as const;
export const SERVICE_TYPES = ["course","consultation","workshop","training","webinar","other"] as const;
export const ACTIVITY_TYPES = ["call","email","whatsapp","meeting","note"] as const;
export const CAMPAIGN_STATUSES = ["draft","active","paused","completed"] as const;
export const WEBINAR_STATUSES = ["scheduled","completed","cancelled"] as const;
export const CONSULT_STATUSES = ["scheduled","completed","cancelled","no_show","rescheduled"] as const;
export const PAYMENT_STATUSES = ["pending","paid","failed","refunded"] as const;
export const ROLES = ["super_admin","business_admin","sales_manager","sales_executive","marketing_manager","marketing_executive","partnership_manager","career_consultant","finance_executive"] as const;

export const opts = (arr: readonly string[]) => arr.map((v) => ({ value: v, label: humanize(v) }));

export const LEAD_STATUS_LABEL: Record<string, string> = {
  new: "New", contacted: "Contacted", qualified: "Qualified", interested: "Interested",
  consultation_scheduled: "Consultation Scheduled", payment_pending: "Payment Pending",
  converted: "Converted", lost: "Lost", nurture: "Nurture",
};

export function tone(value: string): "gray" | "blue" | "green" | "amber" | "red" | "purple" {
  switch (value) {
    case "converted": case "partnership_won": case "paid": case "done": case "completed": case "granted": case "active": return "green";
    case "lost": case "failed": case "cancelled": case "no_show": case "urgent": case "refunded": return "red";
    case "payment_pending": case "pending": case "high": case "negotiation": case "on_hold": case "nurture": case "paused": return "amber";
    case "interested": case "qualified": case "consultation_scheduled": case "meeting_scheduled": case "proposal_shared": case "scheduled": case "open": return "blue";
    case "contacted": case "outreach_initiated": case "medium": return "purple";
    default: return "gray";
  }
}
