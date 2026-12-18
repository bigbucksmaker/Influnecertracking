"use client";

import { sessions } from "@/lib/session-evidence";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import type { LiveTrackerSummary } from "@/lib/live";
import { Card, Badge, Avatar } from "./ui";
import { formatNumber, relativeTime } from "@/lib/format";

const CONTROL =
  "rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-fg placeholder:text-subtle focus:border-accent focus:outline-none";

interface CampaignOpt {
  id: string;
  name: string;
}

export function LiveTrackersManager({
  trackers,
  campaigns,
}: {
  trackers: LiveTrackerSummary[];
  campaigns: CampaignOpt[];
}) {
  const router = useRouter();
  const [tweet, setTweet] = useState("");
  const [label, setLabel] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [intervalSec, setIntervalSec] = useState("5");
  const [maxHours, setMaxHours] = useState("24");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function start() {
    if (!tweet.trim()) {
      setErr("Paste the launch post's URL or id.");
      return;
    }
    if(previous?.status==='live'){router.push(`/live/${previous.id}`);return}
    if(previous&&!window.confirm('This post already has a tracking history. Start a separate session? Earlier readings will be preserved.'))return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/live", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tweet,
          label: label || null,
          campaignId: campaignId || null,
          intervalSec: Number(intervalSec) || 30,
          maxDurationMin: maxHours ? Math.round(Number(maxHours) * 60) : null,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Could not start the tracker");
      setTweet("");
      setLabel("");
      router.push(`/live/${d.trackerId}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not start the tracker");
      setBusy(false);
    }
  }

  const groups=sessions(trackers);
  const liveOnes=groups.filter(([t])=>t.status==='live'),stopped=groups.filter(([t])=>t.status!=='live');
  const postId=tweet.trim().match(/(?:^|status(?:es)?\/)([0-9]+)(?:[/?#]|$)/)?.[1];
  const previous=groups.find(([t])=>t.post.id===postId)?.[0];

  return (
    <div className="space-y-5">
      {/* Start form */}
      <details className="createPanel" open={trackers.length===0}><summary>Track a launch post</summary>
        <p className="mt-1 text-xs text-subtle">
          Paste the post the moment it goes live. Track readings, pace and the
          quote-tweet amplification feed — auto-stops after the window below so credits stay capped.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block min-w-[260px] flex-1">
            <span className="text-xs text-subtle">Tweet URL or id</span>
            <input value={tweet} onChange={(e) => setTweet(e.target.value)} onKeyDown={(e) => e.key === "Enter" && start()} placeholder="https://x.com/founder/status/123…" className={clsx(CONTROL, "mt-1 block w-full")} />
          </label>
          <label className="block">
            <span className="text-xs text-subtle">Label (optional)</span>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Acme launch" className={clsx(CONTROL, "mt-1 block w-44")} />
          </label>
          <label className="block">
            <span className="text-xs text-subtle">Campaign (optional)</span>
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} className={clsx(CONTROL, "mt-1 block")}>
              <option value="">— none —</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-subtle" title="30s ticks need the panel open; the fallback cron runs once a minute">
              Tick rate
            </span>
            <select value={intervalSec} onChange={(e) => setIntervalSec(e.target.value)} className={clsx(CONTROL, "mt-1 block")}>
              <option value="5">Every 5s — realtime (panel open)</option>
              <option value="30">Every 30s</option>
              <option value="60">Every 60s</option>
              <option value="120">Every 2 min</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-subtle">Auto-stop after (h)</span>
            <input value={maxHours} onChange={(e) => setMaxHours(e.target.value)} type="number" min={1} max={168} className={clsx(CONTROL, "mt-1 block w-24 font-mono")} />
          </label>
          <button
            onClick={start}
            disabled={busy}
            className="rounded-lg bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-600 disabled:opacity-60"
          >
            {busy ? "Starting…" : previous?.status==="live"?"Open live session":"Start session"}
          </button>
        </div>
        {previous&&<Link href={`/live/${previous.id}`} className="block mt-2 text-sm underline">Open existing session for this post →</Link>}
        {err && <p className="mt-2 text-sm text-neg">{err}</p>}
      </details>

      {/* Live now */}
      {liveOnes.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-subtle">Live now</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {liveOnes.map((g) => (
              <SessionGroup key={g[0].post.id} group={g} />
            ))}
          </div>
        </div>
      )}

      {/* History */}
      {stopped.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-subtle">Past launches</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {stopped.map((g) => (
              <SessionGroup key={g[0].post.id} group={g} />
            ))}
          </div>
        </div>
      )}

      {trackers.length === 0 && (
        <Card className="p-10 text-center text-sm text-subtle">
          No trackers yet. Paste a launch post above the moment it ships.
        </Card>
      )}
    </div>
  );
}

const utc=(s:string)=>new Date(s).toISOString().slice(0,16).replace('T',' ');
function SessionGroup({group}:{group:LiveTrackerSummary[]}){
 const t=group[0];
 return <div className="min-w-0 space-y-2">{group.length>1&&<p className="text-xs text-muted">{group.length} sessions · {t.uniqueAcrossSessions??'—'} unique quote posts across sessions</p>}
 <TrackerCard t={t}/>
 {group.length>1&&<details><summary className="text-sm cursor-pointer">Other sessions ({group.length-1})</summary>{group.slice(1).map(x=><TrackerCard key={x.id} t={x}/>)}</details>}</div>
}
function TrackerCard({ t }: { t: LiveTrackerSummary }) {
  const live = t.status === "live";
  return (
    <Link href={`/live/${t.id}`}>
      <Card interactive className="p-4">
        <div className="flex items-center gap-2">
          <span
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em]",
              live ? "bg-neg-soft text-neg" : "bg-surface-2 text-subtle",
            )}
          >
            <span className={clsx("h-1.5 w-1.5 rounded-full", live ? "animate-pulse-soft bg-neg" : "bg-subtle")} />
            {live ? "Live" : "Stopped"}
          </span>
          <span className="truncate text-sm font-semibold text-fg">
            {t.label || `@${t.post.author.username}`}
          </span>
          {t.campaignName && <Badge color="purple">{t.campaignName}</Badge>}
          <span className="ml-auto text-xs text-subtle">{relativeTime(t.startedAt)}</span>
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs text-subtle">
          <Avatar src={t.post.author.profilePicture} alt={t.post.author.username} size={18} />
          <span className="line-clamp-1 text-muted">{t.post.text || `@${t.post.author.username}'s post`}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-sm tabular-nums">
          <span className="text-fg">
            {formatNumber(t.latest?.views ?? null)} <span className="text-[10px] text-subtle">views</span>
          </span>
          <span className="text-fg">
            {formatNumber(t.latest?.engagements ?? null)} <span className="text-[10px] text-subtle">eng</span>
          </span>
          <span className="text-fg">
            {t.quoteCount} <span className="text-[10px] text-subtle">QTs</span>
          </span>
          <span className="text-money-400">
            {t.rosterQuoteCount} <span className="text-[10px] text-subtle">list matches</span>
          </span>
        </div>
        <p className="mt-2 text-xs text-muted">{utc(t.startedAt)} to {t.stoppedAt?utc(t.stoppedAt):live?'now':'unknown'} UTC</p>
      </Card>
    </Link>
  );
}
