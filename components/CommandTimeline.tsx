"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import s from "./CommandTimeline.module.css";

type Measure = { at: number; views: number; engagements: number };
type Quote = Measure & { id: string; handle: string; matched: boolean };
type Props = {
  points: (Measure & { breakBefore: boolean })[];
  events: Quote[];
  zone: string;
  start: number;
  end: number;
};
type Selection = { kind: "point" | "quote"; at: number };
const hour = 3600000;
const number = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
const byTime = (a: Measure, b: Measure) => a.at - b.at;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const handle = (q: Quote) => `@${q.handle.replace(/^@/, "")}`;

function Counts({ item }: { item: Measure }) {
  return (
    <span className={s.counts}>
      <span>
        <strong>{number.format(item.views)}</strong> views
      </span>
      <span>
        <strong>{number.format(item.engagements)}</strong> engagements
      </span>
    </span>
  );
}

export default function CommandTimeline({ points, events, zone, start, end }: Props) {
  const [metric, setMetric] = useState<"views" | "engagements">("views");
  const [hours, setHours] = useState(0);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [width, setWidth] = useState(480);
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(1, Math.round(entry.contentRect.width)));
    });
    if (plot.current) observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);

  const span = Math.max(0, Math.min(end - start, hours ? hours * hour : Infinity));
  const right = clamp(anchor ?? end, start + span, end);
  const left = right - span;
  const x = (at: number) => (span ? ((at - left) / span) * width : width / 2);
  const visible = (item: Measure) => item.at >= left && item.at <= right;
  const samples = points.filter(visible).sort(byTime);
  const quotes = events.filter(visible).sort(byTime);
  const peak = samples.reduce((max, item) => Math.max(max, item[metric]), 1);
  const unit = 10 ** Math.floor(Math.log10(peak / 4));
  const step = Math.max(1, ([1, 2, 3, 5, 10].find((n) => n * unit >= peak / 4) ?? 10) * unit);
  const y = (item: Measure) => 174 - (item[metric] / (4 * step)) * 160;
  const lines: string[][] = [];
  for (const point of samples) {
    if (point.breakBefore || !lines.length) lines.push([]);
    lines[lines.length - 1]!.push(`${x(point.at)},${y(point)}`);
  }

  // Keep every tick at its timestamp. Only the hit targets are grouped.
  const groups: { pixel: number; items: Quote[] }[] = [];
  for (const q of quotes) {
    const pixel = clamp(x(q.at), 16, width - 16);
    const last = groups[groups.length - 1];
    if (last && pixel - last.pixel < 36) last.items.push(q);
    else groups.push({ pixel, items: [q] });
  }
  const group =
    selection?.kind === "quote"
      ? groups.find((g) => g.items.some((q) => q.at === selection.at))
      : undefined;
  const selectedIndex =
    selection?.kind === "point" ? samples.findIndex((p) => p.at === selection.at) : -1;
  const index = selectedIndex < 0 ? samples.length - 1 : selectedIndex;
  const current = samples[index];
  const focus = group ? selection?.at : current?.at;
  const { date, time, exact } = useMemo(() => {
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options }).format;
    const clock = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
    return {
      date: format({ month: "short", day: "numeric" }),
      time: format({ ...clock, second: span < 60000 ? "2-digit" : undefined }),
      exact: format({
        ...clock,
        month: "short",
        day: "numeric",
        second: "2-digit",
        timeZoneName: "short",
      }),
    };
  }, [zone, span]);
  const divisions = span === 0 ? 0 : Math.max(1, Math.min(6, Math.floor(width / 90)));
  const showDate = date(left) !== date(right) || span >= 24 * hour;
  function move(direction: number) {
    setAnchor(clamp(right + direction * span, start + span, end));
    setSelection(null);
  }
  function inspect(i: number) {
    const point = samples[clamp(i, 0, samples.length - 1)];
    if (point) setSelection({ kind: "point", at: point.at });
  }
  function nearest(clientX: number) {
    if (!plot.current || !samples.length) return;
    const pixel = clientX - plot.current.getBoundingClientRect().left;
    let best = 0;
    samples.forEach((p, i) => {
      if (Math.abs(x(p.at) - pixel) < Math.abs(x(samples[best]!.at) - pixel)) best = i;
    });
    if (group || best !== index) inspect(best);
  }

  return (
    <section aria-label="Performance timeline" className={s.timeline}>
      <div className={s.header}>
        <div role="group" aria-label="Measured metric" className={s.segment}>
          {(["views", "engagements"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>
              <i className={key === "views" ? s.green : s.indigo} />
              {key === "views" ? "Views" : "Engagements"}
            </button>
          ))}
        </div>
        <div className={s.tools}>
          <div role="group" aria-label="Time window" className={s.segment}>
            {[1, 6, 0].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={hours === n}
                onClick={() => {
                  setHours(n);
                  setAnchor(n && selection && focus !== undefined ? focus + (n * hour) / 2 : null);
                }}
              >
                {n ? `${n}h` : "All"}
              </button>
            ))}
          </div>
          {hours !== 0 && (
            <>
              <button
                type="button"
                aria-label="Earlier window"
                disabled={left <= start}
                onClick={() => move(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Later window"
                disabled={right >= end}
                onClick={() => move(1)}
              >
                ›
              </button>
            </>
          )}
        </div>
      </div>
      <div className={s.meta}>
        <span>
          {date(left)}
          {showDate && ` – ${date(right)}`} · {zone}
        </span>
        <span>
          {number.format(samples.length)} {samples.length === 1 ? "reading" : "readings"}
          {lines.length > 1 && " · Gaps shown as breaks"}
        </span>
      </div>
      <div className={s.graph} data-metric={metric}>
        <div
          className={s.plot}
          ref={plot}
          role={current ? "slider" : "img"}
          tabIndex={current ? 0 : undefined}
          aria-label={
            current
              ? `Measured ${metric}. Use arrow keys to inspect readings`
              : "No readings in this window"
          }
          aria-valuemin={current ? 1 : undefined}
          aria-valuemax={current ? samples.length : undefined}
          aria-valuenow={current ? index + 1 : undefined}
          aria-valuetext={
            current
              ? `${exact(current.at)}, ${number.format(current.views)} views, ${number.format(current.engagements)} engagements`
              : undefined
          }
          onFocus={() => inspect(index)}
          onPointerDown={(e) => nearest(e.clientX)}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse" || e.buttons) nearest(e.clientX);
          }}
          onKeyDown={(e) => {
            const next: Record<string, number> = {
              ArrowLeft: index - 1,
              ArrowDown: index - 1,
              ArrowRight: index + 1,
              ArrowUp: index + 1,
              Home: 0,
              End: samples.length - 1,
            };
            if (next[e.key] !== undefined) {
              e.preventDefault();
              inspect(next[e.key]!);
            }
          }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={s.rule} style={{ top: 174 - i * 40 }}>
              <span>{compact.format(i * step)}</span>
            </div>
          ))}
          <svg width="100%" height="188" aria-hidden="true">
            {focus !== undefined && (
              <line x1={x(focus)} x2={x(focus)} y1="6" y2="182" stroke="#81958e" strokeDasharray="3 4" />
            )}
            {lines.map((line, i) => (
              <polyline
                key={i}
                points={line.join(" ")}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            ))}
            {samples.map((p, i) => (
              <circle
                key={i}
                cx={x(p.at)}
                cy={y(p)}
                r={samples.length > width / 5 ? 1.6 : 2.8}
                fill="currentColor"
              />
            ))}
            {current && !group && (
              <circle
                cx={x(current.at)}
                cy={y(current)}
                r="5"
                stroke="currentColor"
                strokeWidth="2.5"
                fill="white"
              />
            )}
          </svg>
          {!current && <span className={s.empty}>No readings in this window</span>}
        </div>
        <div className={s.axis} aria-hidden="true">
          {Array.from({ length: divisions + 1 }, (_, i) => {
            const fraction = divisions ? i / divisions : 0.5;
            const at = left + fraction * span;
            return (
              <span
                key={i}
                style={{ left: `${fraction * 100}%`, transform: `translateX(-${fraction * 100}%)` }}
              >
                {time(at)}
                {showDate && <small>{date(at)}</small>}
              </span>
            );
          })}
        </div>
        <div className={s.legend}>
          <strong>Quote posts · {number.format(quotes.length)}</strong>
          <span>
            <i className={s.green} />
            Roster
          </span>
          <span>
            <i className={s.other} />
            Others
          </span>
        </div>
        <div className={s.strip} role="group" aria-label="Quote posts by time">
          {quotes.map((q) => (
            <i key={q.id} style={{ left: x(q.at), background: q.matched ? "#007855" : "#697786" }} />
          ))}
          {!quotes.length && <span>No quote posts in this window</span>}
          {groups.map((g) => {
            const first = g.items[0]!;
            const roster = g.items.filter((q) => q.matched).length;
            const choose = () => setSelection({ kind: "quote", at: first.at });
            return (
              <button
                type="button"
                key={first.id}
                style={{ left: g.pixel }}
                aria-pressed={group === g}
                data-kind={!roster ? "other" : roster === g.items.length ? "roster" : "mixed"}
                aria-label={`${exact(first.at)}: ${g.items.length === 1 ? handle(first) : `${g.items.length} quote posts`}, ${roster} roster, ${g.items.length - roster} others`}
                onFocus={choose}
                onClick={choose}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") choose();
                }}
              >
                <span>{g.items.length > 1 ? g.items.length : null}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className={s.detail} aria-live="polite" aria-atomic="true">
        {group ? (
          <div
            key={group.items[0]!.id}
            className={s.list}
            tabIndex={0}
            role="region"
            aria-label="Selected quote posts"
          >
            {group.items.map((q) => (
              <div key={q.id} className={s.row}>
                <div>
                  <b>{handle(q)}</b> · {q.matched ? "Roster" : "Other"}
                  <time>{exact(q.at)}</time>
                </div>
                <Counts item={q} />
              </div>
            ))}
          </div>
        ) : current ? (
          <div className={s.row}>
            <div>
              <b>Measured {metric}</b>
              <time>{exact(current.at)}</time>
            </div>
            <Counts item={current} />
          </div>
        ) : (
          <span>
            {quotes.length
              ? "Select a quote post for details."
              : "No measurements or quote posts in this window."}
          </span>
        )}
      </div>
    </section>
  );
}
