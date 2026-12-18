import { cachedCampaigns } from "@/lib/cache";
import { CampaignsManager } from "@/components/CampaignsManager";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // headroom for Neon cold-starts (see lib/db.ts retry)

export default async function CampaignsPage() {
  const campaigns = await cachedCampaigns();
  return (
    <>
      <PageHeader
        title="Campaigns" description="Compare paid posts with each creator’s usual reach and engagement. Rates don’t affect the score."
      />
      <a href="/campaigns/execution" className="inline-block mb-5 font-medium underline">Campaign execution · Confirmations and deliverables →</a>
      <CampaignsManager campaigns={campaigns} />
    </>
  );
}
