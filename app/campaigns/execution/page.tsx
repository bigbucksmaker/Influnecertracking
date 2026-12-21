import { requireUser } from "@/lib/api";
import { redirect } from "next/navigation";
import CampaignDesk from "@/components/CampaignDesk";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; plan?: string }>;
}) {
  const gate = await requireUser();
  if ("error" in gate) redirect("/login");
  const { id, plan } = await searchParams;
  const query =
    typeof id === "string" && id
      ? "?id=" + encodeURIComponent(id)
      : typeof plan === "string" && plan
        ? "?plan=" + encodeURIComponent(plan)
        : "";
  return <CampaignDesk query={query} key={query} />;
}
