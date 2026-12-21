import { requireUser } from "@/lib/api";
import { redirect } from "next/navigation";
import { cachedLeaderboard } from "@/lib/cache";
import { settings, isAdmin } from "@/lib/studio-config";
import Studio from "@/components/Studio";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function Page() {
  const gate = await requireUser();
  if ("error" in gate) redirect("/login");
  const policy = await settings().catch(() => undefined);
  if (policy === undefined)
    return (
      <p>
        Workspace settings unavailable. Check the Studio database setup before
        continuing.
      </p>
    );
  const admin = isAdmin(gate.email) ? (
    <a className="inline-block mb-4 text-sm underline" href="/studio/settings">
      Campaign settings
    </a>
  ) : null;
  if (!policy)
    return (
      <>
        {admin}
        <p>Ask a Studio admin to set up packages before building a roster.</p>
      </>
    );
  const creators = (await cachedLeaderboard())
    .filter((c) => c.status === "active")
    .map((c) => ({
      handle: c.username.toLowerCase(),
      picture: c.profilePicture ?? null,
      display: c.displayName ?? null,
      rate: c.rateQuoteTweet,
      tags: c.tags,
      engagement: c.medianEng,
      thin: c.lowConfidence,
    }));
  return (
    <>
      <Studio
        admin={!!admin}
        policy={{
          ...policy,
          shared: Array.from(
            new Set([
              ...policy.shared,
              ...policy.agreements.flatMap((a) => a.handles),
            ]),
          ),
        }}
        creators={creators}
        email={gate.email}
      />
    </>
  );
}
