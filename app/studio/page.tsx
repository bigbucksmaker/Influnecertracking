import { requireUser } from "@/lib/api";
import { redirect } from "next/navigation";
import { cachedLeaderboard } from "@/lib/cache";
import { settings } from "@/lib/studio-config";
import Studio from "@/components/Studio";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function Page() {
  const gate = await requireUser();
  if ("error" in gate) redirect("/login");
  const policy = settings();
  if (!policy)
    return (
      <p>
        Campaign Studio needs a valid private STUDIO_POLICY_JSON configuration.
      </p>
    );
  const creators = (await cachedLeaderboard())
    .filter((c) => c.status === "active")
    .map((c) => ({
      handle: c.username.toLowerCase(),
      rate: c.rateQuoteTweet,
      tags: c.tags,
      engagement: c.medianEng,
      thin: c.lowConfidence,
    }));
  return <Studio policy={policy} creators={creators} email={gate.email} />;
}
