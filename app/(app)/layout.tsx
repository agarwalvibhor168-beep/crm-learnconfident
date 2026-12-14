import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canAccess, type ModuleKey } from "@/lib/rbac";
import { humanize } from "@/lib/utils";
import { logout } from "../(auth)/login/actions";
import { Sidebar, type NavItem } from "@/components/sidebar";

const NAV: (NavItem & { module: ModuleKey })[] = [
  { module: "dashboard", href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { module: "leads", href: "/leads", label: "Leads", icon: "Users" },
  { module: "students", href: "/students", label: "Students", icon: "GraduationCap" },
  { module: "colleges", href: "/colleges", label: "Colleges", icon: "Building2" },
  { module: "corporates", href: "/corporates", label: "Corporates", icon: "Briefcase" },
  { module: "pipeline_b2c", href: "/pipeline/b2c", label: "B2C Pipeline", icon: "Kanban" },
  { module: "pipeline_b2b", href: "/pipeline/b2b", label: "B2B Pipeline", icon: "Handshake" },
  { module: "tasks", href: "/tasks", label: "Tasks & Follow-ups", icon: "ListChecks" },
  { module: "campaigns", href: "/campaigns", label: "Campaigns", icon: "Megaphone" },
  { module: "webinars", href: "/webinars", label: "Webinars", icon: "Video" },
  { module: "consultations", href: "/consultations", label: "Consultations", icon: "CalendarClock" },
  { module: "services", href: "/services", label: "Courses & Services", icon: "BookOpen" },
  { module: "payments", href: "/payments", label: "Payments", icon: "IndianRupee" },
  { module: "employees", href: "/employees", label: "Employees", icon: "UserCog" },
  { module: "reports", href: "/reports", label: "Reports", icon: "BarChart3" },
  { module: "settings", href: "/settings", label: "Admin Settings", icon: "Settings" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  const sb = await createClient();
  const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", me.id).is("read_at", null);
  const items = NAV.filter((n) => canAccess(me.role, n.module)).map(({ module: _m, ...n }) => n);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="border-b border-slate-200 px-5 py-4">
          <p className="text-base font-bold text-brand-700">LearnConfident</p>
          <p className="text-xs text-slate-400">CRM</p>
        </div>
        <Sidebar items={items} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur">
          <details className="md:hidden">
            <summary className="cursor-pointer list-none rounded-md border border-slate-300 px-3 py-1.5 text-sm">Menu</summary>
            <div className="absolute left-2 top-12 z-40 w-60 rounded-xl border border-slate-200 bg-white shadow-lg"><Sidebar items={items} /></div>
          </details>
          <div className="hidden md:block" />
          <div className="flex items-center gap-3">
            <Link href="/tasks#notifications" className="relative rounded-md p-2 text-slate-500 hover:bg-slate-100" aria-label="Notifications">
              <Bell className="h-4 w-4" />
              {!!count && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">{count}</span>}
            </Link>
            <div className="text-right leading-tight">
              <p className="text-sm font-medium text-slate-800">{me.full_name}</p>
              <p className="text-xs text-slate-400">{humanize(me.role)}</p>
            </div>
            <form action={logout}><button className="rounded-md p-2 text-slate-500 hover:bg-slate-100" aria-label="Sign out"><LogOut className="h-4 w-4" /></button></form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
