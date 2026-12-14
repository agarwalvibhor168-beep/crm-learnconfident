import { OrgDetail } from "@/components/org-detail";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <OrgDetail id={(await params).id} />; }
