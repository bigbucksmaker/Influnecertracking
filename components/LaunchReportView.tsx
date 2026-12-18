"use client";
import Link from "next/link";
import { useState } from "react";
import type { LaunchReportView as ReportData } from "@/lib/launch-report";
import { LaunchTimeline } from "./LaunchTimeline";
import { Card, StatCard } from "./ui";
const fmt = (n: number) => n.toLocaleString("en-US");
const stamp = (s: string) =>
  new Date(s).toISOString().slice(0, 16).replace("T", " ");
export function LaunchReportView({ report }: { report: ReportData }) {
  const { stats: s } = report,
    obs = s.observed;
  const [range, setRange] = useState<number | null>(null);
  const [limit, show] = useState(50);
  const quotes = (s.impacts ?? []).map((q) => ({
    tweetId: q.quoteTweetId,
    authorUsername: q.authorUsername,
    views: q.qtViews,
    postedAt: q.qtPostedAt,
    isRoster: q.isRoster,
  }));
  const end = Date.parse(s.series.at(-1)?.t ?? s.windowEnd);
  const readings =
    range == null
      ? s.series
      : s.series.filter((x) => Date.parse(x.t) >= end - range * 60000);
  return (
    <div className="space-y-5">
      <Link href={`/live/${report.trackerId}`} className="text-sm underline">
        ← Back to session
      </Link>
      <h1 className="text-2xl font-semibold">{report.headline}</h1>
      <p className="text-sm text-muted">
        @{s.author} · {stamp(s.windowStart)} to {stamp(s.windowEnd)} UTC{" "}
        {s.postUrl && (
          <a
            className="underline"
            href={s.postUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open post ↗
          </a>
        )}
      </p>
      <Card className="space-y-2 p-5 text-sm">
        {obs ? (
          <p>{report.narrative?.summary}</p>
        ) : (
          <p>
            Archived report. Original sampling settings are unknown. Estimates
            and historical commentary are hidden. Earlier reports may include
            pre-session readings.
          </p>
        )}
        <p>
          Timing cannot establish who produced a change in views. List matches
          do not confirm bookings. Quote views can overlap; do not add them to
          the main counter.
        </p>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Views at last reading"
          value={fmt(s.endViews)}
          sub={`First reading: ${fmt(s.startViews)}`}
        />
        <StatCard
          label="Net view change"
          value={fmt(s.viewsGained)}
          sub={`${s.durationMin} min between readings`}
        />
        <StatCard
          label="Peak sampled rate"
          value={obs?.peak != null ? `${fmt(obs.peak)}/min` : "Unavailable"}
          sub={obs?.at ? `${stamp(obs.at)} UTC` : "No qualifying interval"}
        />
        <StatCard
          label="Quote posts found"
          value={s.qtCount}
          sub={`${s.rosterQtCount} list matches`}
        />
      </div>
      {s.counters && (
        <Card className="p-5">
          <h2 className="font-semibold">Net changes in X counters</h2>
          <div className="mt-3 flex flex-wrap gap-6">
            {Object.entries(s.counters).map(([k, n]) => (
              <span key={k}>
                {k}: <b>{fmt(n)}</b>
              </span>
            ))}
          </div>
        </Card>
      )}
      {obs && (
        <LaunchTimeline
          series={readings}
          quotes={quotes}
          range={range}
          onRange={setRange}
          limited={quotes.length < s.qtCount}
          interval={obs.intervalSec}
          truncated={false}
        />
      )}
      <Card className="p-5">
        <h2 className="font-semibold">
          Quote activity · {fmt(s.qtTotalViews)} combined quote views
        </h2>
        <p className="my-3 text-xs text-muted">
          Publication times in UTC. Views reflect the latest observation stored
          in this report, not incremental reach.
        </p>
        {quotes.slice(0, limit).map((q) => (
          <div
            key={q.tweetId}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3 text-sm"
          >
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href={`https://x.com/${encodeURIComponent(q.authorUsername)}/status/${encodeURIComponent(q.tweetId)}`}
            >
              @{q.authorUsername} ↗
            </a>
            <span>
              {q.isRoster ? "List match · " : ""}
              {stamp(q.postedAt)}
            </span>
            <b>{fmt(q.views)} views</b>
          </div>
        ))}
        {limit < quotes.length && (
          <button className="mt-3 underline" onClick={() => show(limit + 50)}>
            Show more quotes
          </button>
        )}
      </Card>
    </div>
  );
}
