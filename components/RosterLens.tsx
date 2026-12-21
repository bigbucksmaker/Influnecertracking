"use client";

import { useRef, useState } from "react";
import type { Deal, Creator } from "@/lib/studio";
import { Avatar } from "./ui";
import s from "./RosterLens.module.css";

type Props = {
  flags?: Map<string, { prior: boolean; keeps: number; replaces: number }>;
  deals: Deal[];
  pool: Deal[];
  people: Map<
    string,
    Creator & { picture?: string | null; display?: string | null }
  >;
  room: number;
  locked: Set<string>;
  onLock: (d: Deal) => void;
  onChange: (ds: Deal[]) => void;
  busy: boolean;
  tags: string[];
};
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const usd = (n: number) => money.format(n);
const handles = (d: Deal) => d.members.map((m) => m.handle);
const key = (d: Deal) => JSON.stringify(handles(d).sort());
const names = (d: Deal) =>
  handles(d)
    .map((h) => `@${h}`)
    .join(" + ");
const fit = (d: Deal) =>
  d.members.reduce((a, m) => a + m.score, 0) / d.members.length;
const price = (d: Deal) =>
  usd(d.rate) + (d.shared || d.members.length > 1 ? " total" : "");
const columns = {
  name: "Creator",
  seats: "Seats",
  cost: "Cost",
  score: "Fit score",
  matches: "Tag matches",
};
type Sort = keyof typeof columns;

export default function RosterLens({
  deals,
  flags = new Map<
    string,
    { prior: boolean; keeps: number; replaces: number }
  >(),
  pool,
  people,
  room,
  locked,
  onLock,
  onChange,
  busy,
  tags,
}: Props) {
  const [evidenceFilter, signal] = useState("all");
  const [table, setTable] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("score");
  const [desc, setDesc] = useState(true);
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [search, setSearch] = useState("");
  const [within, setWithin] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const spent = deals.reduce((a, d) => a + d.rate, 0);
  const remaining = room - spent;
  const owned = new Set(deals.flatMap(handles));
  const fixed = (d: Deal) => handles(d).some((h) => locked.has(h));
  const matches = (d: Deal, q: string) => {
    const term = q.trim().toLowerCase().replace(/^@/, "");
    return (
      !term ||
      handles(d).some((h) =>
        [h, people.get(h)?.display, ...(people.get(h)?.tags ?? [])].some((t) =>
          t?.toLowerCase().includes(term),
        ),
      )
    );
  };
  const hits = (d: Deal) =>
    new Set(
      handles(d)
        .flatMap((h) => people.get(h)?.tags ?? [])
        .filter((t) => t !== "Roster" && tags.includes(t)),
    ).size;
  const value = (d: Deal) =>
    ({
      seats: d.members.length,
      cost: d.rate,
      score: fit(d),
      matches: hits(d),
      name: names(d),
    })[sort];
  const rows = deals
    .filter(
      (d) =>
        matches(d, query) &&
        (evidenceFilter === "all" ||
          handles(d).some((h) => {
            const flag = flags.get(h);
            return evidenceFilter === "influence"
              ? flag?.prior || flag?.keeps
              : evidenceFilter === "topic"
                ? people
                    .get(h)
                    ?.tags.some((t) => t !== "Roster" && tags.includes(t))
                : people.get(h)?.thin;
          })),
    )
    .sort((a, b) => {
      const x = value(a),
        y = value(b);
      return (
        (desc ? -1 : 1) *
        (typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y))
      );
    });
  const current = deals.find((d) => key(d) === source);
  const choices = current
    ? pool
        .filter(
          (d) =>
            d.members.length === current.members.length &&
            new Set(handles(d)).size === d.members.length &&
            !handles(d).some((h) => owned.has(h)) &&
            Number.isFinite(d.rate) &&
            d.rate > 0 &&
            matches(d, search) &&
            (!within || d.rate <= remaining + current.rate),
        )
        .sort((a, b) => fit(b) - fit(a) || a.rate - b.rate)
    : [];
  const next =
    choices.find((d) => key(d) === target) ??
    choices.find((d) => d.rate <= remaining + (current?.rate ?? 0)) ??
    choices[0];
  const delta = next && current ? next.rate - current.rate : 0;
  const after = remaining - delta;
  const allowed = current && next && !fixed(current) && after >= 0 && !busy;
  function compare(d: Deal) {
    setSource(key(d));
    setTarget("");
    setSearch("");
    setWithin(false);
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "start" });
    });
  }
  function close() {
    setSource("");
    opener.current?.focus();
  }
  function order(k: Sort) {
    setSort(k);
    setDesc(k === sort ? !desc : k !== "name");
  }
  function profile(m: Deal["members"][number], expanded = false) {
    const p = people.get(m.handle);
    const thin = !p || p.thin || !Number.isFinite(p.engagement);
    const signalInfo = flags.get(m.handle);
    const interests = (p?.tags ?? [])
      .filter((t) => t !== "Roster")
      .sort((a, b) => Number(tags.includes(b)) - Number(tags.includes(a)));
    // Only extract aggregate signals; the reason can contain private campaign titles.
    const history = m.reason.match(
      /(?:No roster history|\d+ lists · \d+ marked posted · \d+ paid only(?: · \d+ bundled)?)/,
    )?.[0];
    const team = m.reason.match(/(?:^| \/ )(Team [+-]?\d+):/)?.[1];
    const evidence = (
      <div className={s.evidence}>
        <div>
          {thin
            ? "Limited data · engagement unavailable"
            : `Median engagement ${p.engagement.toLocaleString("en-US")}`}{" "}
          · Fit {m.score.toFixed(1)}
        </div>
        <div>
          Topic matches:{" "}
          {interests.filter((t) => tags.includes(t)).join(", ") ||
            "None recorded"}
        </div>
        <div>
          Team influence:{" "}
          {signalInfo
            ? `${signalInfo.prior ? "Flagged · " : ""}${signalInfo.keeps} keep / ${signalInfo.replaces} replace reviews`
            : "Not reviewed"}
        </div>
        {history && <div>{history}</div>}
        {team && <div>{team}</div>}
        <div className={s.chips}>
          {interests.length
            ? interests.map((t) => (
                <span key={t} data-match={tags.includes(t)}>
                  {tags.includes(t) ? "✓ " : ""}
                  {t}
                </span>
              ))
            : "No tags recorded"}
        </div>
      </div>
    );
    return (
      <div key={m.handle} className={s.member}>
        <a
          className={s.person}
          href={`/influencer/${encodeURIComponent(m.handle)}`}
          target="_blank"
          rel="noreferrer"
        >
          <Avatar src={p?.picture ?? null} alt={m.handle} size={38} />
          <div>
            <strong>{p?.display || `@${m.handle}`} ↗</strong>
            {p?.display && <div>@{m.handle}</div>}
          </div>
        </a>
        {!expanded && (signalInfo?.prior || !!signalInfo?.keeps) && (
          <div className={s.meta}>Team influence signal</div>
        )}
        {expanded ? (
          evidence
        ) : (
          <details>
            <summary>
              {thin ? (
                <span className={s.warn}>Limited data</span>
              ) : (
                interests[0] || "Evidence"
              )}{" "}
              · {m.score.toFixed(1)}
            </summary>
            {evidence}
          </details>
        )}
      </div>
    );
  }
  function actions(d: Deal) {
    return (
      <div className={s.actions}>
        <button
          type="button"
          disabled={busy}
          aria-label={`Lock ${names(d)}`}
          aria-pressed={fixed(d)}
          onClick={() => onLock(d)}
        >
          {fixed(d) ? "Locked" : "Lock"}
        </button>
        <button
          type="button"
          disabled={busy}
          aria-label={`Compare ${names(d)}`}
          onClick={(e) => {
            opener.current = e.currentTarget;
            compare(d);
          }}
        >
          Compare
        </button>
      </div>
    );
  }
  function side(d: Deal, title: string) {
    return (
      <div className={s.side}>
        <div className={s.kicker}>{title}</div>
        <div className={s.rate}>{price(d)}</div>
        {d.members.map((m) => profile(m, true))}
      </div>
    );
  }
  const sortKeys = Object.keys(columns) as Sort[];
  return (
    <div className={s.lens}>
      <div className={s.bar}>
        <div className={s.fill}>
          <strong>Roster</strong> · {owned.size} seats · {usd(spent)}
          <div className={remaining < 0 ? s.warn : s.meta}>
            {usd(remaining)} remaining
          </div>
        </div>
        <div className={s.actions}>
          {[false, true].map((t) => (
            <button
              key={String(t)}
              type="button"
              aria-pressed={table === t}
              onClick={() => setTable(t)}
            >
              {t ? "Table" : "Grid"}
            </button>
          ))}
        </div>
      </div>
      {current && (
        <div
          className={s.panel}
          tabIndex={-1}
          ref={panel}
          role="region"
          aria-label="Compare deals"
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
        >
          <div className={s.bar}>
            <strong className={s.fill}>
              Compare · {current.members.length}{" "}
              {current.members.length === 1 ? "seat" : "seats"}
            </strong>
            <button type="button" onClick={close}>
              Close
            </button>
          </div>
          <p>
            Only unselected deals with the same seat count appear. Bundles stay
            together.
          </p>
          <div className={s.bar}>
            <input
              className={s.fill}
              type="search"
              aria-label="Find candidate"
              placeholder="Find candidate or tag"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setTarget("");
              }}
            />
            <button
              type="button"
              aria-pressed={within}
              onClick={() => {
                setWithin(!within);
                setTarget("");
              }}
            >
              Within budget
            </button>
          </div>
          <div className={s.pair}>
            <label>
              In roster
              <select
                value={source}
                onChange={(e) => {
                  const d = deals.find((d) => key(d) === e.target.value);
                  if (d) compare(d);
                }}
              >
                {deals.map((d) => (
                  <option key={key(d)} value={key(d)}>
                    {names(d)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Candidate ({choices.length})
              <select
                disabled={!next}
                value={next ? key(next) : ""}
                onChange={(e) => setTarget(e.target.value)}
              >
                {!next && <option value="">None available</option>}
                {choices.map((d) => (
                  <option key={key(d)} value={key(d)}>
                    {names(d)} · {price(d)} · Fit {fit(d).toFixed(1)}
                    {remaining + current.rate < d.rate ? " · Over budget" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={s.pair}>
            {side(current, "Current")}
            {next ? (
              side(next, "Replacement")
            ) : (
              <div className={s.side}>
                No matching deal.{" "}
                {within || search
                  ? "Clear the filters or choose another pick."
                  : "Try another seat count."}
              </div>
            )}
          </div>
          <div className={s.bar} aria-live="polite">
            <div className={s.fill}>
              {next && (
                <>
                  <strong>
                    Cost change {delta > 0 ? "+" : ""}
                    {usd(delta)}
                  </strong>
                  <div>
                    Remaining: {usd(remaining)} → {usd(after)}
                  </div>
                  {after < 0 && (
                    <div className={s.warn}>{usd(-after)} over budget</div>
                  )}
                </>
              )}
              {fixed(current) && (
                <div className={s.warn}>Unlock this deal before swapping.</div>
              )}
            </div>
            <button
              type="button"
              className={s.primary}
              disabled={!allowed}
              onClick={() => {
                if (!allowed || !next) return;
                close();
                onChange(deals.map((d) => (d === current ? next : d)));
              }}
            >
              Apply swap
            </button>
          </div>
        </div>
      )}
      <div className={s.bar}>
        <input
          type="search"
          className={s.fill}
          placeholder="Find a creator or tag"
          aria-label="Filter roster"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className={s.actions}>
          <select
            aria-label="Evidence filter"
            value={evidenceFilter}
            onChange={(e) => signal(e.target.value)}
          >
            <option value="all">All evidence</option>
            <option value="influence">Team influence signal</option>
            <option value="topic">Topic match</option>
            <option value="thin">Limited data</option>
          </select>
          <select
            aria-label="Sort roster by"
            value={sort}
            onChange={(e) => order(e.target.value as Sort)}
          >
            {sortKeys.map((k) => (
              <option key={k} value={k}>
                {columns[k]}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={desc ? "Sort ascending" : "Sort descending"}
            onClick={() => setDesc(!desc)}
          >
            {desc ? "↓" : "↑"}
          </button>
        </div>
      </div>
      <div className={s.meta}>
        Team influence reflects recorded preferences, not measured reach. Price
        and topic overlap are separate. Fit ranks picks, not predicted results.
        Bundles show average fit and total cost.{" "}
        {tags.length ? "✓ marks a brief tag." : "No brief tags selected."}
      </div>
      {!rows.length ? (
        <p>
          {deals.length
            ? "No matching picks. Clear the search to see everyone."
            : "No picks yet."}
        </p>
      ) : table ? (
        <div
          className={s.scroll}
          role="region"
          aria-label="Sortable roster"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                {sortKeys.map((k) => (
                  <th
                    key={k}
                    scope="col"
                    aria-sort={
                      sort !== k ? "none" : desc ? "descending" : "ascending"
                    }
                  >
                    <button type="button" onClick={() => order(k)}>
                      {columns[k]}
                      {sort === k ? (desc ? " ↓" : " ↑") : ""}
                    </button>
                  </th>
                ))}
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={key(d)}>
                  <td>{d.members.map((m) => profile(m))}</td>
                  <td>{d.members.length}</td>
                  <td>{price(d)}</td>
                  <td>{fit(d).toFixed(1)}</td>
                  <td>{tags.length ? hits(d) : "—"}</td>
                  <td>{actions(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={s.grid}>
          {rows.map((d) => (
            <div key={key(d)} className={s.card}>
              <div className={s.bar}>
                <span className={s.kicker}>
                  {d.members.length > 1
                    ? `Bundle · ${d.members.length} seats`
                    : "Solo"}
                </span>
                <strong>{price(d)}</strong>
              </div>
              <div className={s.fill}>{d.members.map((m) => profile(m))}</div>
              {actions(d)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
