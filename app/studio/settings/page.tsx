import { requireUser } from "@/lib/api";
import { redirect, notFound } from "next/navigation";
import { isAdmin, workspace } from "@/lib/studio-config";
import StudioSettings from "@/components/StudioSettings";
export const dynamic = "force-dynamic";
export default async function Page() {
  const gate = await requireUser();
  if ("error" in gate) redirect("/login");
  if (!isAdmin(gate.email)) notFound();
  const data = await workspace().catch(() => null);
  if (!data)
    return (
      <p>
        Workspace unavailable. Check the Studio settings table and
        configuration.
      </p>
    );
  const { policy, version } = data;
  return <StudioSettings initial={policy} version={version} />;
}
