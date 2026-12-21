"use client";
import { useEffect, useState, useRef } from "react";
import { goal, type CommandData, type Choice } from "@/lib/command";
import CommandTimeline from "./CommandTimeline";
import s from "./LaunchCommand.module.css";
const number = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString("en-US");
const usd = (n: number) => "$" + number(n);
const span = (ms: number) => {
  const m = Math.floor(Math.abs(ms) / 60000);
  return m < 1 ? "<1m" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};
const choiceURL = (c: Choice) =>
  "/command?" +
  (c.key.startsWith("t:") ? "tracker" : "campaign") +
  "=" +
  encodeURIComponent(c.key.slice(2));
function format(at: number, zone: string) {
  return new Date(at).toLocaleString("en-GB", {
    timeZone: zone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
function Signal({
  title,
  value,
  detail,
}: {
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <div className={s.signal}>
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
function Operations({ data }: { data: CommandData }) {
  const { ops, selected, observations: o } = data;
  const [filter, setFilter] = useState("All"),
    [search, find] = useState("");
  if (!ops)
    return (
      <section className={s.panel}>
        <h2>Campaign operations</h2>
        <p>
          {data.opsUnavailable
            ? "Execution data unavailable. No totals have been inferred."
            : selected?.campaign
              ? "No execution roster for this campaign."
              : "This tracker has no linked campaign. Directory membership is not a booking."}
        </p>
        <a href="/campaigns/execution">Open execution →</a>
      </section>
    );
  const { stats: x, terms: t } = ops;
  const counts = new Map<string, number>();
  for (const event of o.events)
    if (event.matched && !event.verified)
      counts.set(event.handle, (counts.get(event.handle) ?? 0) + 1);
  const rows = ops.members.map((m) => ({
    ...m,
    review: counts.get(m.handle) ?? 0,
  }));
  const tests: Record<string, (m: (typeof rows)[number]) => boolean> = {
    All: () => true,
    "Awaiting reply": (m) => m.status === "Contacted",
    "Not contacted": (m) => m.status === "Pending",
    "Review quotes": (m) => !!m.review,
    "Needs quote": (m) => m.status === "Confirmed" && !m.quote,
    "Needs comment": (m) => m.status === "Confirmed" && !m.comment,
    Delivered: (m) => m.quote && m.comment,
    Declined: (m) => m.status === "Declined",
  };
  const shown = rows.filter(
    (m) =>
      tests[filter](m) &&
      m.handle.includes(search.trim().toLowerCase().replace(/^@/, "")),
  );
  return (
    <div className={s.lower}>
      <section className={s.panel}>
        <div className={s.heading}>
          <h2>Creator delivery</h2>
          <a
            href={
              "/campaigns/execution?id=" +
              encodeURIComponent(selected!.campaign!)
            }
          >
            Update execution ↗
          </a>
        </div>
        <div className={s.delivery}>
          <b>
            {x.done} / {x.seats} delivered
          </b>
          <span>
            {x.accepted} confirmed · {x.declined} declined
          </span>
        </div>
        <div className={s.seats} aria-hidden>
          {rows.map((m) => (
            <i
              key={m.handle}
              data-state={m.quote && m.comment ? "done" : m.status}
            />
          ))}
        </div>
        <div className={s.key}>
          {["Delivered", "Confirmed", "Contacted", "Pending", "Declined"].map(
            (k, i) => (
              <span key={k}>
                <i data-state={i === 0 ? "done" : k} />
                {i === 1 ? "Confirmed, incomplete" : k}
              </span>
            ),
          )}
        </div>
        <p>
          Campaign-wide checks. Detected quotes on this post need review unless
          the exact link was recorded. Missing observations are not failed
          deliveries.
        </p>
        <div className={s.tools}>
          <select
            aria-label="Delivery filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {Object.entries(tests).map(([k, test]) => (
              <option value={k} key={k}>
                {k} ({rows.filter(test).length})
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Search booked creators"
            value={search}
            onChange={(e) => find(e.target.value)}
            placeholder="Find a creator"
          />
        </div>
        <div className={s.scroller}>
          <table>
            <thead>
              <tr>
                <th>Creator</th>
                <th>Booking</th>
                <th>Quote</th>
                <th>Comment</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.handle}>
                  <td>
                    @{m.handle}
                    {m.shared && <small>Shared</small>}
                    {m.review > 0 && (
                      <small className={s.warn}>{m.review} to review</small>
                    )}
                  </td>
                  <td data-label="Booking">{m.status}</td>
                  {[m.quote, m.comment].map((v, i) => (
                    <td
                      key={i}
                      data-label={i ? "Comment" : "Quote"}
                      className={v ? s.positive : undefined}
                    >
                      {v
                        ? "✓ Logged"
                        : m.status === "Confirmed"
                          ? "Pending"
                          : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <p>No matching creators.</p>}
        </div>
      </section>
      <section className={s.panel}>
        <div className={s.heading}>
          <h2>Campaign economics</h2>
          <small>USD</small>
        </div>
        <div className={s.money}>
          <span>Projected profit</span>
          <strong>{usd(x.profit)}</strong>
          <b className={x.margin < t.margin ? s.warn : s.positive}>
            {x.margin.toFixed(1)}% margin · {t.margin}% target
          </b>
        </div>
        <dl className={s.ledger}>
          {(
            [
              ["Client fee", t.fee],
              ["Original creator plan", t.originalSpend],
              ["Projected creator cost", x.projected],
              ["Repost supplier", t.repost],
              [
                ops.expenses === null ? "Expense reserve" : "Actual expenses",
                ops.expenses ?? t.reserve,
              ],
              ["Confirmed agreements", x.confirmed],
              ["Delivered agreements", x.complete],
              ["Payments recorded", x.paid],
              ["Outstanding", x.due],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{usd(v)}</dd>
            </div>
          ))}
        </dl>
        <p>
          Shared agreements count once. Payments reduce the outstanding balance,
          not profit. Actual expenses replace the reserve.
        </p>
      </section>
    </div>
  );
}
function Activity({ data, zone }: { data: CommandData; zone: string }) {
  const [q, search] = useState(""),
    [scope, filter] = useState("All"),
    [sort, order] = useState("Latest"),
    [limit, more] = useState(20);
  const events = data.observations.events;
  const rows = events.filter(
    (e) =>
      (scope === "All" ||
        (scope === "Roster" && e.matched) ||
        (scope === "Review" && e.matched && !e.verified) ||
        (scope === "Outside window" && !e.inWindow)) &&
      e.handle.includes(q.toLowerCase().trim().replace(/^@/, "")),
  );
  if (sort !== "Latest")
    rows.sort((a, b) =>
      sort === "Engagement" ? b.engagements - a.engagements : b.views - a.views,
    );
  return (
    <section className={s.panel}>
      <div className={s.heading}>
        <h2>Quote activity</h2>
        <small>
          {number(rows.length)} of {number(events.length)} unique posts
        </small>
      </div>
      <p>
        Sorted by post time or each quote’s own last observed counters.
        Discovery is partial. These are not additional views on the launch post.
      </p>
      <div className={s.tools}>
        <input
          type="search"
          value={q}
          placeholder="Search quote authors"
          aria-label="Search quote authors"
          onChange={(e) => {
            search(e.target.value);
            more(20);
          }}
        />
        <select
          aria-label="Quote filter"
          value={scope}
          onChange={(e) => {
            filter(e.target.value);
            more(20);
          }}
        >
          {["All", "Roster", "Review", "Outside window"].map((k) => (
            <option
              key={k}
              disabled={!data.ops && (k === "Roster" || k === "Review")}
            >
              {k}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort quotes"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          {["Latest", "Engagement", "Views"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className={s.scroller}>
        <table>
          <thead>
            <tr>
              <th>Author</th>
              <th>Published · {zone}</th>
              <th>Views</th>
              <th>Engagement</th>
              <th>Last read</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((e) => (
              <tr key={e.id}>
                <td>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={"https://x.com/i/status/" + e.id}
                  >
                    @{e.handle} ↗
                  </a>
                  {e.matched && (
                    <small className={e.verified ? s.positive : s.warn}>
                      {e.verified ? "Recorded quote" : "Roster · review"}
                    </small>
                  )}
                </td>
                <td data-label={"Published · " + zone}>
                  {format(e.at, zone)}
                  {!e.inWindow && <small>Outside session</small>}
                </td>
                <td data-label="Views">{number(e.views)}</td>
                <td data-label="Engagement">{number(e.engagements)}</td>
                <td data-label="Last read">{format(e.captured, zone)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p>
            {events.length
              ? "No matching quotes."
              : "No quotes collected yet. This does not establish that none were published."}
          </p>
        )}
      </div>
      {rows.length > limit && (
        <button className={s.more} onClick={() => more((n) => n + 30)}>
          Show more quotes ↓
        </button>
      )}
    </section>
  );
}
export function Overview({ data }: { data: CommandData }) {
  const { observations: o, ops, selected: c, post, windows, now } = data;
  if (!c)
    return (
      <section className={s.panel}>
        <h2>No launches yet</h2>
        <a href="/live">Open live posts →</a>
      </section>
    );
  const last = o.points.at(-1),
    zone = ops?.zone ?? "UTC",
    target = goal(ops?.terms.target),
    start = Math.min(...windows.map((w) => w.start)),
    end = Math.max(...windows.map((w) => w.end));
  const checked = Math.max(0, ...windows.map((w) => w.checked ?? 0)),
    multiple =
      c.campaign &&
      data.choices.filter((x) => x.campaign === c.campaign).length > 1;
  const ratio =
    target && last && !multiple ? (100 * last.views) / target : null;
  const state = !post
    ? "No tracker"
    : !o.live
      ? "Stopped"
      : !last
        ? "Awaiting data"
        : o.stale
          ? "Stale readings"
          : "Tracking";
  return (
    <>
      <div className={s.heading}>
        <div>
          <h1>{c.label}</h1>
          <p>
            {data.launch ? `Scheduled ${format(data.launch, zone)} · ` : ""}
            {zone}
            {post
              ? ` · ${span(Math.max(0, end - post.published))} after publication${o.live ? "" : " at stop"}`
              : ""}
          </p>
        </div>
        <span className={s.badge} data-state={state}>
          {state}
        </span>
      </div>
      {post && (
        <>
          <div className={s.hero}>
            <section className={s.lead}>
              <div className={s.heading}>
                <span>
                  {o.live ? "Latest observed views" : "Views at last reading"}
                </span>
                <small>{last ? format(last.at, zone) : "No sample"}</small>
              </div>
              <strong>{number(last?.views)}</strong>
              {ratio !== null ? (
                <>
                  <div className={s.track}>
                    <i style={{ width: Math.min(100, ratio) + "%" }} />
                  </div>
                  <div className={s.heading}>
                    <b>
                      {ratio < 100 && ratio > 99.9 ? "<100" : ratio.toFixed(1)}%
                      of {ops?.terms.target}
                    </b>
                    <span>
                      {last!.views >= target!
                        ? "Target reached"
                        : number(target! - last!.views) + " remaining"}
                    </span>
                  </div>
                </>
              ) : (
                <p>
                  {multiple
                    ? `Campaign target ${ops?.terms.target ?? "not set"} · multiple posts, no combined progress`
                    : target
                      ? "Awaiting first reading"
                      : "No numeric target linked"}
                </p>
              )}
              <div className={s.kpis}>
                <Signal
                  title="Views / min"
                  value={o.pace ? number(Math.round(o.pace.rate)) : "—"}
                  detail={
                    o.pace
                      ? `Last interval · ${span(o.pace.elapsed)}`
                      : "No reliable interval"
                  }
                />
                <Signal
                  title="Engagements"
                  value={number(last?.engagements)}
                  detail="Includes bookmarks"
                />
                <Signal
                  title="Quotes found"
                  value={number(o.events.length)}
                  detail={
                    ops
                      ? `${o.events.filter((x) => x.matched).length} from roster`
                      : "Unique posts"
                  }
                />
              </div>
            </section>
            <section className={s.post}>
              <div className={s.heading}>
                <b>@{post.author}</b>
                <a
                  href={"https://x.com/i/status/" + c.post}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open on X ↗
                </a>
              </div>
              <small>
                {format(post.published, zone)} · {zone}
              </small>
              <blockquote>{post.text || "No post text stored."}</blockquote>
              <div className={s.counters}>
                {(
                  [
                    ["Likes", last?.likes],
                    ["Replies", last?.replies],
                    ["Reposts", last?.reposts],
                    ["Quotes", last?.quotes],
                  ] as const
                ).map(([label, v]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <b>{number(v)}</b>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <section className={s.panel}>
            <div className={s.heading}>
              <h2>Launch timeline</h2>
              <small>
                {number(o.points.length)} readings · {o.gaps}{" "}
                {o.gaps === 1 ? "break" : "breaks"} · {windows.length}{" "}
                {windows.length === 1 ? "session" : "sessions"}
              </small>
            </div>
            <p>
              Observed counters only. Quote timing does not establish impact.
              Supplier timing is unknown; no organic split is inferred.
            </p>
            <CommandTimeline
              points={o.points}
              events={o.events.filter((e) => e.inWindow)}
              zone={zone}
              start={start}
              end={end}
            />
            <div className={s.health}>
              <span className={o.stale ? s.warn : undefined}>
                Last reading:{" "}
                {last
                  ? format(last.at, zone) +
                    (o.live ? " · " + span(now - last.at) + " ago" : "")
                  : "None"}
              </span>
              <span>
                Quote check: {checked ? format(checked, zone) : "None"}
              </span>
              <span>
                {o.events.filter((e) => !e.inWindow).length} quotes outside
                sessions · {o.skipped} suspect readings excluded
              </span>
            </div>
            <details>
              <summary>Session coverage &amp; source trackers</summary>
              <p>
                Breaks mark separate sessions, drops or gaps longer than 12
                minutes or twice the configured interval, whichever is greater.
                No missing minutes are filled. The post counter and discovered
                quotes can differ. The chart uses all sessions linked to this
                post and campaign.
              </p>
              {windows.map((w) => (
                <a className={s.session} key={w.id} href={"/live/" + w.id}>
                  {format(w.start, zone)} to{" "}
                  {w.live ? "now" : format(w.end, zone)} · {w.interval}s
                  configured ↗
                </a>
              ))}
            </details>
          </section>
        </>
      )}
      {!post && (
        <section className={s.panel}>
          <h2>Waiting for a linked launch post</h2>
          <p>
            No tracker is linked. Bookings and economics are available
            independently of post data.
          </p>
          <a href={"/campaigns/" + c.campaign}>Campaign analytics ↗</a> ·{" "}
          <a href="/live">Live posts ↗</a>
        </section>
      )}
      <Operations data={data} />
      {post && <Activity data={data} zone={zone} />}
    </>
  );
}
export default function LaunchCommand({ query }: { query: string }) {
  const pinned = useRef(query);
  const [data, set] = useState<CommandData | null>(null),
    [error, warn] = useState(""),
    [refresh, bump] = useState(0),
    [busy, wait] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    let locked = false;
    async function load() {
      if (locked || ctl.signal.aborted || document.hidden) return;
      locked = true;
      wait(true);
      try {
        const r = await fetch("/api/command?" + pinned.current, {
          signal: ctl.signal,
          cache: "no-store",
        });
        const payload = await r.json();
        if (!r.ok) {
          if (r.status === 401 || r.status === 403 || r.status === 404)
            set(null);
          throw Error(payload.error);
        }
        if (ctl.signal.aborted) return;
        if (payload.selected)
          pinned.current = choiceURL(payload.selected).split("?")[1];
        set(payload);
        warn("");
      } catch {
        if (!ctl.signal.aborted)
          warn(
            "Refresh failed. Any values shown are from the last successful read.",
          );
      } finally {
        locked = false;
        if (!ctl.signal.aborted) wait(false);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      ctl.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [query, refresh]);
  return (
    <div className={s.root}>
      <div className={s.nav}>
        <a href="/live">Live posts</a>
        <span>/</span>
        <b>Launch command centre</b>
        {data?.selected && <a href={choiceURL(data.selected).replace("/command?","/reports?")}>Launch report ↗</a>}
        <a href="/campaigns/execution">Execution ↗</a>
      </div>
      <div className={s.controls}>
        {data?.selected && (
          <select
            aria-label="Choose campaign or launch post"
            value={data.selected.key}
            onChange={(e) => {
              const c = data.choices.find((x) => x.key === e.target.value);
              if (c) location.assign(choiceURL(c));
            }}
          >
            {data.choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.active ? "● " : ""}
                {c.label} ·{" "}
                {c.post ? "Post …" + c.post.slice(-7) : "No tracker"}
              </option>
            ))}
          </select>
        )}
        <small>
          {data
            ? "Read " + format(data.now, data.ops?.zone ?? "UTC") + " · "
            : ""}
          60s refresh · collection runs separately
        </small>
        <button disabled={busy} onClick={() => bump((n) => n + 1)}>
          {busy ? "Reading…" : "Refresh"}
        </button>
      </div>
      {error && (
        <p role="alert" className={s.warn}>
          {error} <a href="/command">All launches</a>
        </p>
      )}
      {data && <Overview key={data.selected?.key} data={data} />}
    </div>
  );
}
