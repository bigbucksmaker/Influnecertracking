import { cachedShortlists, cachedCampaigns } from "@/lib/cache";
import { ShortlistsManager } from "@/components/ShortlistsManager";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // headroom for Neon cold-starts (see lib/db.ts retry)

export default async function ShortlistsPage() {
  const [shortlists, campaigns] = await Promise.all([cachedShortlists(), cachedCampaigns()]);
  return (
    <>
      <PageHeader
        title="Shortlists" description="Compare saved creators by campaign. Add notes or export the list as a CSV."
      />
      <ShortlistsManager
        shortlists={shortlists}
        campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))}
      />
    </>
  );
}
