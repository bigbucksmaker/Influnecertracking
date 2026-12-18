"use client";
import { useMemo, useState } from "react";
import type { EventRow, Reading } from "@/lib/launch-window";
import { launchWindow } from "@/lib/launch-window";
import { formatNumber } from "@/lib/format";
import css from "./LaunchTimeline.module.css";
const clock = (t: number) => new Date(t).toISOString().slice(11, 16);
const stamp = (t: number) =>
  new Date(t).toISOString().slice(5, 16).replace("T", " ");
export function LaunchTimeline({
  series,
  quotes,
  interval,
  limited,
  range,
  onRange,
  truncated,
}: {
  series: Reading[];
  quotes: EventRow[];
  interval: number;
  limited: boolean;
  range: number | null;
  onRange: (n: number | null) => void;
  truncated: boolean;
}) {
  const data = useMemo(
    () => launchWindow(series, quotes, interval),
    [series, quotes, interval],
  );
  const [metric, select] = useState<"pace" | "engPace">("pace");
  const [focus, pin] = useState<number | null>(null);
  const [matches, filter] = useState(false);
  const bins = data?.bins ?? [],
    ceiling = Math.max(1, ...bins.map((b) => b[metric] ?? 0));
  const events = bins.map((b) =>
    b.events.filter((q) => !matches || q.isRoster),
  );
  const inRange=bins.reduce((n,x)=>n+x.events.length,0);
  const peak = Math.max(1, ...events.map((e) => e.length));
  const chosen =
      focus == null ? bins.length - 1 : Math.min(focus, bins.length - 1),
    b = bins[chosen];
  const unit = metric === "pace" ? "views" : "engagements";
  const picked = events[chosen] ?? [];
  return (
    <section className={css.root} aria-label="Launch timeline">
      <header>
        <h2>Launch timeline</h2>
        <div className={css.controls}>
          {[15, 60, 360, null].map((n, i) => (
            <button
              key={i}
              aria-pressed={range === n}
              onClick={() => {
                onRange(n);
                pin(null);
              }}
            >
              {["15m", "1h", "6h", truncated ? "Recent" : "All"][i]}
            </button>
          ))}
        </div>
      </header>
      {!data || !b ? (
        <p>Fewer than two readings in this window. Select a wider range.</p>
      ) : (
        <>
          <div className={css.caption}>
            <div className={css.controls}>
              <button
                aria-pressed={metric === "pace"}
                onClick={() => select("pace")}
              >
                Views
              </button>
              <button
                aria-pressed={metric === "engPace"}
                onClick={() => select("engPace")}
              >
                Engagements
              </button>
            </div>
            <span>
              {series.length} readings · {Math.round(data.coverage * 100)}% of
              time closely sampled
            </span>
          </div>
          <p>
            {inRange} of {quotes.length} quote posts published between the displayed readings · {quotes.length-inRange} outside or undated{matches?` · ${events.flat().length} list matches shown`:''}
          </p><p>
            Average {unit} per minute · scale 0 to{" "}
            {formatNumber(Math.ceil(ceiling))}
          </p>
          <div
            className={css.plot}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse") return;
              const box = e.currentTarget.getBoundingClientRect();
              pin(
                Math.max(
                  0,
                  Math.min(
                    bins.length - 1,
                    Math.floor(
                      ((e.clientX - box.left) * bins.length) / box.width,
                    ),
                  ),
                ),
              );
            }}
          >
            {bins.map((x, i) => (
              <button
                key={i}
                aria-label={`${stamp(x.from)} UTC, ${events[i].length} quotes`}
                tabIndex={-1}
                aria-pressed={i === chosen}
                onClick={() => pin(i)}
              >
                <span className={css.chart}>
                  <i
                    data-sparse={x.sparse}
                    style={{
                      height: `${(100 * Math.max(0, x[metric] ?? 0)) / ceiling}%`,
                    }}
                  />
                </span>
                <span className={css.activity}>
                  <i
                    style={{ height: `${(100 * events[i].length) / peak}%` }}
                  />
                </span>
                <span
                  className={css.health}
                  data-state={
                    x.gap
                      ? "gap"
                      : x.sparse
                        ? "sparse"
                        : !x.elapsed
                          ? "empty"
                          : "ok"
                  }
                />
              </button>
            ))}
          </div>
          <div className={css.scale}>
            <span>{stamp(data.start)}</span>
            <span>UTC</span>
            <span>{stamp(data.end)}</span>
          </div>
          <div className={css.legend}>
            <span>Quote posts</span>
            <span>Closely sampled</span>
            <span>Sparse average</span>
            <span>Gap or correction</span>
          </div>
          <input
            aria-label="Inspect a time interval"
            type="range"
            min={0}
            max={bins.length - 1}
            value={chosen}
            onChange={(e) => pin(+e.target.value)}
          />
          <div className={css.inspector}>
            <header>
              <strong>
                {stamp(b.from)} to {clock(b.to)} UTC
              </strong>
              <button onClick={() => pin(null)}>Latest interval ↗</button>
            </header>
            <div className={css.metrics}>
              <div>
                <b>
                  {b[metric] == null || b[metric] < 0
                    ? "N/A"
                    : formatNumber(Math.round(b[metric]))}
                </b>
                {unit} / min
              </div>
              <div>
                <b>{b.samples}</b>readings
              </div>
              <div>
                <b>{picked.length}</b>quote posts
              </div>
              <div>
                <b>{new Set(picked.map((q) => q.authorUsername.toLowerCase())).size}</b>
                distinct authors
              </div>
            </div>
            {b.gap && <p>Gap or counter correction. Excluded from the rate.</p>}
            {b.sparse && (
              <p>Sparse readings. This average is not an instantaneous rate.</p>
            )}
            <label>
              <input
                type="checkbox"
                checked={matches}
                onChange={(e) => filter(e.target.checked)}
              />{" "}
              Show only list matches in the quote track and links
            </label>
            <div className={css.links}>
              {picked.length
                ? picked.map((q) => (
                    <a
                      key={q.tweetId}
                      href={`https://x.com/${encodeURIComponent(q.authorUsername)}/status/${encodeURIComponent(q.tweetId)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      @{q.authorUsername} · {formatNumber(q.views)} views ↗
                    </a>
                  ))
                : "No matching quotes observed here."}
            </div>
          </div>
          <p>
            Each interval groups changes by when the reading arrived. Close
            sampling means at most twice the configured interval, with a
            two-minute tolerance floor. Blank columns have no usable delta.
            Quote markers use publication time; view counts are the latest
            observed, not incremental reach.
            {limited
              ? " Partial timeline: not all records available."
              : ""}
          </p>
        </>
      )}
    </section>
  );
}
