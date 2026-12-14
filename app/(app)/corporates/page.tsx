import { OrgList } from "@/components/org-list";
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) { return <OrgList type="corporate" q={(await searchParams).q} />; }
