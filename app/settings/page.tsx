import { getSettings } from "@/lib/settings";
import { SettingsForm } from "@/components/SettingsForm";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await getSettings();
  return (
    <>
      <PageHeader
        title="Workspace settings" description="Set scoring weights, spending limits and polling frequency for everyone."
      />
      <SettingsForm settings={settings} />
    </>
  );
}
