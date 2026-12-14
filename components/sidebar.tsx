"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Users, GraduationCap, Building2, Briefcase, Kanban, Handshake, ListChecks, Megaphone, Video, CalendarClock, BookOpen, IndianRupee, UserCog, BarChart3, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = { LayoutDashboard, Users, GraduationCap, Building2, Briefcase, Kanban, Handshake, ListChecks, Megaphone, Video, CalendarClock, BookOpen, IndianRupee, UserCog, BarChart3, Settings };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS };

export function Sidebar({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="flex h-full flex-col gap-0.5 overflow-y-auto p-3" aria-label="Main">
      {items.map((it) => {
        const Icon = ICONS[it.icon];
        const active = path === it.href || path.startsWith(it.href + "/");
        return (
          <Link key={it.href} href={it.href}
            className={cn("flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium",
              active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100")}>
            <Icon className="h-4 w-4 shrink-0" /> {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
