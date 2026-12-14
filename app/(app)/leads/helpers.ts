import { buttonVariants } from "@/components/ui/primitives";
export { opts, LEAD_STATUSES, PRIORITIES, CATEGORIES, LEAD_STATUS_LABEL } from "@/lib/constants";
export const buttonLike = (variant: "primary" | "outline" | "ghost" | "danger", size: "sm" | "md" | "icon") => buttonVariants({ variant, size });
