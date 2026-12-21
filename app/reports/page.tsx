import { redirect } from "next/navigation";
import { requireUser } from "@/lib/api";
import LaunchReport from "@/components/LaunchReport";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tracker?: string; campaign?: string }>;
}) {
  const gate = await requireUser();
  if ("error" in gate) redirect("/login");
  const q = await searchParams;
  const params = new URLSearchParams();
  for (const k of ["campaign", "tracker"] as const) {
    const value = q[k];
    if (value !== undefined)
      params.set(k, typeof value === "string" ? value : "");
  }
  return <LaunchReport key={params.toString()} query={params.toString()} />;
}
