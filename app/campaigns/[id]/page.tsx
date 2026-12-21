import {prisma} from "@/lib/db";
import { notFound } from "next/navigation";
import { cachedCampaignDetail, cachedShortlists } from "@/lib/cache";
import { getSettings } from "@/lib/settings";
import { listTrackers } from "@/lib/live";
import { CampaignDetail } from "@/components/CampaignDetail";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // headroom for Neon cold-starts (see lib/db.ts retry)

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [campaign, settings, shortlists, trackers] = await Promise.all([
    cachedCampaignDetail(id),
    getSettings(),
    cachedShortlists(),
    listTrackers(id),
  ]);
  if (!campaign) notFound();
  // Analytics remains available before execution storage is provisioned.
  const linked=await prisma.campaignExecution.findUnique({where:{campaignId:id},select:{campaignId:true}}).catch(()=>null);
  return (<>
    {linked&&<a href={'/campaigns/execution?id='+encodeURIComponent(id)} className="inline-block mb-4 font-medium underline">Open confirmations and deliverables →</a>}
    <a className="inline-block underline mb-4 mx-2" href={"/command?campaign="+encodeURIComponent(id)}>Launch command centre →</a>
    <CampaignDetail
      campaign={campaign}
      underdeliverThreshold={settings.underdeliverThreshold}
      rosterShortlists={shortlists.filter((s) => s.campaignId === id)}
      trackers={trackers}
    /></>
  );
}
