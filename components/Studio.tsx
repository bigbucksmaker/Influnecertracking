"use client";
import { useEffect, useState } from "react";
import {
  allocate,
  historyModel,
  budget,
  rank,
  categories,
  reasons,
  type Policy,
  type Creator,
  type Decision,
  type Snapshot,
  type Deal,
} from "@/lib/studio";
import {
  DEFAULT_RESERVE,
  priceDraft,
  validTerms,
  draftIssue,
  rosterCsv,
  type Roster,
} from "@/lib/studio-draft";
import { Avatar } from "./ui";
import RosterCompanions from "./RosterCompanions";
import styles from "./Studio.module.css";
type Plan = {
  snapshot: Snapshot;
  id: string;
  author: string;
  decisions: Decision[];
};
const usd = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
const count = (ds: Deal[]) => ds.reduce((s, d) => s + d.members.length, 0);
const spend = (ds: Deal[]) => ds.reduce((s, d) => s + d.rate, 0);
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
async function call(data?: object, before = "") {
  const r = await fetch(
    "/api/studio" + (before ? "?before=" + encodeURIComponent(before) : ""),
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const json = await r.json();
  if (!r.ok) throw Error(json.error || "Request failed");
  return json;
}
function Review({
  plan,
  email,
  onVote,
}: {
  plan: Plan;
  email: string;
  onVote: (v: Decision) => Promise<void>;
}) {
  const s = plan.snapshot,
    all = s.deals.flatMap((d) =>
      d.members.map((m) => ({ ...m, rate: d.rate, shared: d.shared })),
    );
  const mine = plan.decisions.filter((v) => v.reviewer === email);
  const [index, setIndex] = useState(0),
    [reason, setReason] = useState(reasons[0]),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  const current = all[index];
  const history = plan.decisions.filter((d) => d.handle === current.handle);
  function move(i: number) {
    setIndex(i);
    setNote("");
    setReason(reasons[0]);
  }
  async function vote(verdict: string) {
    setBusy(true);
    try {
      await onVote({
        handle: current.handle,
        category: s.category,
        reviewer: email,
        planId: plan.id,
        verdict,
        reason,
        note,
      });
      const next = all.findIndex(
        (m) =>
          m.handle !== current.handle &&
          !mine.some((v) => v.handle === m.handle),
      );
      move(next < 0 ? 0 : next);
    } catch {
      /* Parent displays error */
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>
        {s.client} · {s.category} · {s.tier.name} · {mine.length}/{all.length}{" "}
        reviewed by you
      </summary>
      <p>
        {s.domain} · {usd(spend(s.deals))} creator spend · saved by{" "}
        {plan.author}
      </p>
      <fieldset disabled={busy}>
        <select
          aria-label="Review creator"
          value={index}
          onChange={(e) => move(+e.target.value)}
        >
          {all.map((m, i) => (
            <option key={m.handle} value={i}>
              {mine.some((v) => v.handle === m.handle) ? "✓ " : ""}@{m.handle}
            </option>
          ))}
        </select>
        <h3>
          @{current.handle} · {usd(current.rate)}{" "}
          {current.shared ? "for the full bundle" : ""}
        </h3>
        <p>{current.reason}</p>
        {history.map((v) => (
          <p key={v.reviewer}>
            {v.reviewer}: {v.verdict} / {v.reason} {v.note}
          </p>
        ))}
        <div className={styles.line}>
          <select
            aria-label="Decision reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <input
            value={note}
            maxLength={400}
            aria-label="Context"
            placeholder="Why? Who instead?"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className={styles.line}>
          {["keep", "replace", "neutral"].map((v) => (
            <button key={v} onClick={() => vote(v)}>
              {v}
            </button>
          ))}
          <button onClick={() => move((index + 1) % all.length)}>Skip</button>
        </div>
      </fieldset>
    </details>
  );
}
export default function Studio({
  admin,
  policy,
  creators,
  email,
}: {
  policy: Policy;
  admin: boolean;
  creators: (Creator & { picture: string | null; display: string | null })[];
  email: string;
}) {
  const [view, setView] = useState("Roster"),
    [query, setQuery] = useState("");
  const people = new Map(creators.map((c) => [c.handle, c] as const));
  const [plans, setPlans] = useState<Plan[]>([]),
    [votes, setVotes] = useState<Decision[]>([]),
    [msg, setMsg] = useState(""),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false);
  const [client, setClient] = useState(""),
    [url, setUrl] = useState(""),
    [tier, setTier] = useState(policy.tiers[0]),
    [other, setOther] = useState(DEFAULT_RESERVE),
    [margin, setMargin] = useState(policy.margins.initial),
    [category, setCategory] = useState("Other"),
    [tags, setTags] = useState<string[]>([]),
    [contracts, setContracts] = useState("");
  const [roster, setRoster] = useState<Roster | null>(null),
    [dirty, setDirty] = useState(false),
    [pool, setPool] = useState<Deal[]>([]),
    [search, setSearch] = useState("");
  const [reference, setReference] = useState("");
  const [useHistory, setUseHistory] = useState(true);
  const history = policy.history ?? [];
  const choices = Array.from(new Set(creators.flatMap((c) => c.tags))).sort();
  const room = budget(tier, margin, other);
  const termsOk = validTerms(tier, margin, other);
  const draft = roster && priceDraft(roster, tier, margin, other);
  const issue = draft ? draftIssue(draft, room) : "";
  function allowDiscard() {
    return (
      !roster ||
      !dirty ||
      window.confirm(
        "Discard this unsaved draft and its picks? Cancel to keep editing.",
      )
    );
  }
  function resetBrief() {
    if (!allowDiscard()) return false;
    setRoster(null);
    setDirty(false);
    setMsg("");
    return true;
  }
  function markChanged() {
    setDirty(!!roster);
    setMsg("");
  }
  function editPicks(deals: Deal[]) {
    if (!roster || busy) return;
    setRoster({ ...roster, deals });
    markChanged();
  }
  const refresh = async (before = "") => {
    const x = await call(undefined, before);
    setVotes(x.decisions);
    setPlans((old) =>
      before
        ? [
            ...old,
            ...x.plans.filter((p: Plan) => !old.some((a) => a.id === p.id)),
          ]
        : x.plans,
    );
  };
  useEffect(() => {
    refresh().catch((e) => setMsg(message(e)));
  }, []); // independent of generation
  function brief() {
    const parsed = new URL(url.includes("://") ? url : "https://" + url);
    if (
      !client.trim() ||
      !["http:", "https:"].includes(parsed.protocol) ||
      !parsed.hostname.includes(".") ||
      parsed.hostname.length > 253 ||
      !/^[a-z0-9.-]+$/i.test(parsed.hostname) ||
      parsed.username ||
      parsed.password
    )
      throw Error("Enter a client and valid website.");
    return { client: client.trim(), domain: parsed.hostname };
  }
  async function generate(ai: boolean) {
    setBusy(true);
    setMsg("");
    try {
      const input = brief();
      if (
        !termsOk ||
        room <= 0 ||
        !Number.isInteger(tier.aim) ||
        tier.aim < tier.min ||
        tier.aim > tier.max
      )
        throw Error("Check the fee, costs and seat target.");
      if (!allowDiscard()) return;
      let cat = category,
        selected = tags;
      if (ai) {
        try {
          const x = await call({
            action: "suggest",
            ...input,
            tags: choices.slice(0, 250),
          });
          cat = x.category;
          selected = x.tags;

          setMsg(
            "Inferred from name and domain only. Check category and tags.",
          );
        } catch {
          setMsg("AI unavailable. Used the visible category and tags.");
        }
      }
      const bundles = contracts
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => {
          const [price, ...handles] = l.trim().split(/[,\s]+/);
          return {
            rate: Number(price),
            handles: handles.map((h) => h.replace(/^@/, "").toLowerCase()),
          };
        });
      const options = rank(
        creators,
        policy,
        cat,
        selected,
        votes,
        bundles,
        useHistory
          ? { client: input.client, aim: tier.aim, reference }
          : undefined,
      );
      const deals = allocate(options, tier, room);
      setView("Roster");
      setQuery("");
      setPool(options);
      setCategory(cat);
      setTags(selected);
      setRoster({ ...input, category: cat, deals });
      setDirty(true);
      setSearch("");
      requestAnimationFrame(() =>
        document.getElementById("draft-summary")?.focus(),
      );
    } catch (e) {
      setMsg(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy || !draft || issue) return;
    setBusy(true);
    try {
      await call({ action: "save", snapshot: draft });
      setDirty(false);
      setMsg("Saved a snapshot. Review is optional.");
      await refresh();
    } catch (e) {
      setMsg(message(e));
    } finally {
      setBusy(false);
    }
  }
  function download(format: "json" | "csv") {
    if (busy || !draft || issue) return;
    const a = document.createElement("a");
    const csv = format === "csv";
    a.href = URL.createObjectURL(
      new Blob(
        [csv ? rosterCsv(draft, room) : JSON.stringify(draft, null, 2)],
        {
          type: csv ? "text/csv;charset=utf-8" : "application/json",
        },
      ),
    );
    a.download = `campaign-draft.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const ds = draft?.deals ?? [],
    cost = spend(ds),
    profit = tier.fee - tier.repost - other - cost,
    n = count(ds),
    selectedHandles = new Set(
      ds.flatMap((d) => d.members.map((m) => m.handle)),
    );
  const model =
    draft && useHistory && history.length
      ? historyModel(history, draft.category, {
          client: draft.client,
          aim: tier.aim,
          reference,
        })
      : null;
  const pastPicks = model
    ? Array.from(selectedHandles).map((h) => model.evidence(h))
    : [];
  const available = pool.filter(
    (d) =>
      !d.members.some((m) => selectedHandles.has(m.handle)) &&
      d.members.some((m) =>
        m.handle.includes(search.toLowerCase().replace(/^@/, "")),
      ),
  );
  const match = query.trim().toLowerCase().replace(/^@/, "");
  const selected = ds.filter((d) =>
    d.members.some(
      (m) =>
        m.handle.includes(match) ||
        people.get(m.handle)?.display?.toLowerCase().includes(match),
    ),
  );
  return (
    <div className={styles.root}>
      <header className="intro">
        <h1>Campaign Studio</h1>
        <div className="switcher">
          <button aria-pressed={!review} onClick={() => setReview(false)}>
            Build
          </button>
          <button aria-pressed={review} onClick={() => setReview(true)}>
            Team review
          </button>
        </div>
        {admin && (
          <a className={styles.settings} href="/studio/settings">
            Campaign settings ↗
          </a>
        )}
      </header>
      {msg && <p role="status">{msg}</p>}
      {review ? (
        <section>
          <h2>Review at your own pace</h2>
          <p>
            Keep or replace nudges future drafts in the same category. Neutral
            clears your preference. No vote changes a saved list.
          </p>
          {!plans.length && (
            <p>No snapshots loaded. Save a draft or refresh.</p>
          )}
          <button onClick={() => refresh().catch((e) => setMsg(message(e)))}>
            Refresh
          </button>
          {plans.map((p) => (
            <Review
              key={p.id}
              plan={p}
              email={email}
              onVote={async (v) => {
                try {
                  await call({ action: "vote", ...v });
                  const update = (a: Decision[]) =>
                    [
                      v,
                      ...a.filter(
                        (x) =>
                          !(
                            x.planId === v.planId &&
                            x.reviewer === email &&
                            x.handle === v.handle
                          ),
                      ),
                    ].slice(0, 1000);
                  setVotes(update);
                  setPlans((old) =>
                    old.map((q) =>
                      q.id === p.id
                        ? { ...q, decisions: update(q.decisions) }
                        : q,
                    ),
                  );
                  setMsg("Preference recorded.");
                } catch (e) {
                  setMsg(message(e));
                  throw e;
                }
              }}
            />
          ))}
          {plans.length >= 10 && (
            <button
              onClick={() =>
                refresh(plans[plans.length - 1].id).catch((e) =>
                  setMsg(message(e)),
                )
              }
            >
              Load older snapshots
            </button>
          )}
        </section>
      ) : (
        <>
          <section className={styles.builder}>
            <fieldset disabled={busy}>
              <div className={styles.brief}>
                <h2>Campaign brief</h2>
                <p>
                  Reposts cover the view target. Choose creators for their
                  audience and influence.
                </p>
                <div className={styles.line}>
                  <label>
                    Client
                    <input
                      placeholder="Company name"
                      value={client}
                      maxLength={120}
                      onChange={(e) =>
                        resetBrief() && setClient(e.target.value)
                      }
                    />
                  </label>
                  <label>
                    Website
                    <input
                      value={url}
                      placeholder="example.com"
                      onChange={(e) => resetBrief() && setUrl(e.target.value)}
                    />
                  </label>
                  <label>
                    View target
                    <select
                      value={tier.name}
                      onChange={(e) =>
                        resetBrief() &&
                        setTier(
                          policy.tiers.find((t) => t.name === e.target.value)!,
                        )
                      }
                    >
                      {policy.tiers.map((t) => (
                        <option key={t.name}>{t.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {history.length > 0 && (
                  <div className={styles.line}>
                    <label>
                      Selection method
                      <select
                        value={useHistory ? "history" : "fit"}
                        onChange={(e) =>
                          resetBrief() &&
                          setUseHistory(e.target.value === "history")
                        }
                      >
                        <option value="history">Team history + brief</option>
                        <option value="fit">
                          Brief + team preferences only
                        </option>
                      </select>
                    </label>
                    {useHistory && (
                      <label>
                        Reference campaign
                        <select
                          value={reference}
                          onChange={(e) =>
                            resetBrief() && setReference(e.target.value)
                          }
                        >
                          <option value="">
                            Automatic · {history.length} lists
                          </option>
                          {history.map((r) => (
                            <option value={r.title} key={r.title}>
                              {r.title} ({Object.keys(r.members).length})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
                <details>
                  <summary>Adjust terms, audience and bundles</summary>
                  <div className={styles.line}>
                    <label>
                      Actual fee ($)
                      <input
                        type="number"
                        min={1}
                        max={10000000}
                        step={1}
                        value={Number.isFinite(tier.fee) ? tier.fee : ""}
                        onChange={(e) => {
                          markChanged();
                          setTier({ ...tier, fee: e.target.valueAsNumber });
                        }}
                      />
                    </label>
                    <label>
                      Creators
                      <input
                        type="number"
                        min={tier.min}
                        max={tier.max}
                        value={tier.aim}
                        onChange={(e) =>
                          resetBrief() &&
                          setTier({ ...tier, aim: +e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Product
                      <select
                        value={category}
                        onChange={(e) =>
                          resetBrief() && setCategory(e.target.value)
                        }
                      >
                        {categories.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Relevant tags (multi-select)
                    <select
                      multiple
                      value={tags}
                      onChange={(e) =>
                        resetBrief() &&
                        setTags(
                          Array.from(e.target.selectedOptions, (o) => o.value),
                        )
                      }
                    >
                      {choices.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  {policy.agreements?.map((a) => (
                    <button
                      type="button"
                      key={a.handles[0]}
                      onClick={() => {
                        if (!resetBrief()) return;
                        setContracts((old) =>
                          [old, `${a.rate} ${a.handles.join(" ")}`]
                            .filter(Boolean)
                            .join("\n"),
                        );
                      }}
                    >
                      Add {a.vendor} · {a.handles.length} accounts ·{" "}
                      {usd(a.rate)}
                    </button>
                  ))}
                  <label>
                    One agreement per line: total USD followed by all handles
                    <textarea
                      placeholder="1200 @first @second"
                      value={contracts}
                      onChange={(e) =>
                        resetBrief() && setContracts(e.target.value)
                      }
                    />
                  </label>
                </details>
                <p className={styles.disclosure}>
                  AI receives the client name, domain and available tags, not
                  rates. Disclose paid work.
                </p>
              </div>
              <aside className={styles.estimate}>
                <small>Available for creators</small>
                <strong>{termsOk ? usd(room) : "—"}</strong>
                {draft && termsOk && (
                  <p aria-live="polite">
                    {usd(cost)} selected ·{" "}
                    {room < cost
                      ? `Over budget by ${usd(cost - room)}`
                      : `${usd(room - cost)} remaining`}
                  </p>
                )}
                <dl>
                  <div>
                    <dt>Amplification fee</dt>
                    <dd>{Number.isInteger(tier.fee) ? usd(tier.fee) : "—"}</dd>
                  </div>
                  <div>
                    <dt>Reposts</dt>
                    <dd>{usd(tier.repost)}</dd>
                  </div>
                  <div>
                    <dt>Roster size</dt>
                    <dd>
                      {tier.min} to {tier.max}
                    </dd>
                  </div>
                </dl>
                <label>
                  Reserve for other direct costs ($)
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    step={1}
                    value={Number.isFinite(other) ? other : ""}
                    onChange={(e) => {
                      markChanged();
                      setOther(e.target.valueAsNumber);
                    }}
                  />
                </label>
                {!termsOk && (
                  <p role="alert">
                    Use a positive fee and a reserve of zero or more, in whole
                    dollars up to $10,000,000.
                  </p>
                )}
                {tier.high && <p>Confirm fee, up to {usd(tier.high)}</p>}
                <label>
                  Target margin {margin}%
                  <input
                    type="range"
                    min={policy.margins.min}
                    max={policy.margins.max}
                    value={margin}
                    onChange={(e) => {
                      markChanged();
                      setMargin(+e.target.value);
                    }}
                  />
                </label>
                <button className={styles.build} onClick={() => generate(true)}>
                  {busy ? "Working…" : "Build roster →"}
                </button>
                <button onClick={() => generate(false)}>
                  Use manual settings
                </button>
              </aside>
            </fieldset>
          </section>
          {draft && (
            <section className={styles.output}>
              <h2 id="draft-summary" tabIndex={-1}>
                {draft.client} <small> / {draft.category}</small>
              </h2>
              <p>{tags.join(" · ") || "No matching tags selected"}</p>
              <div className={styles.totals}>
                {[
                  ["Creators", n],
                  ["Creator spend", usd(cost)],
                  [
                    cost > room && termsOk ? "Over budget" : "Remaining",
                    termsOk ? usd(Math.abs(room - cost)) : "—",
                  ],
                  ["Gross profit", termsOk ? usd(profit) : "—"],
                  [
                    "Margin",
                    termsOk
                      ? ((profit * 100) / tier.fee).toFixed(1) + "%"
                      : "—",
                  ],
                ].map(([label, v]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {termsOk && profit >= 0 && (
                <div className={styles.split} aria-hidden>
                  {[
                    cost,
                    tier.repost,
                    other,
                    tier.fee - tier.repost - other - cost,
                  ].map((v, i) => (
                    <span
                      key={i}
                      style={{ width: `${(100 * v) / tier.fee}%` }}
                    />
                  ))}
                </div>
              )}
              {termsOk && (
                <p>
                  Creators {usd(cost)} · Reposts {usd(tier.repost)} · Reserve{" "}
                  {usd(other)} · Gross profit {usd(profit)}
                </p>
              )}
              {dirty && <p>Unsaved draft · Changes are local until saved.</p>}
              {issue && (
                <p role="alert">
                  {issue} Save and downloads are unavailable until resolved.
                </p>
              )}
              <div className={styles.line}>
                <button disabled={busy || !!issue} onClick={save}>
                  Save for review
                </button>
                <button
                  disabled={busy || !!issue}
                  onClick={() => download("csv")}
                >
                  Download CSV
                </button>
                <button
                  disabled={busy || !!issue}
                  onClick={() => download("json")}
                >
                  Download JSON
                </button>
              </div>
              <nav aria-label="Draft views" className={styles.tabs}>
                {[
                  "Roster",
                  "Add creators",
                  ...(model ? ["History", "Pairings"] : []),
                ].map((tab) => (
                  <button
                    key={tab}
                    aria-pressed={view === tab}
                    onClick={() => setView(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </nav>
              {view === "History" && model && (
                <div className={styles.context}>
                  <h3>Where this roster comes from</h3>
                  <div className={styles.line}>
                    <span>
                      <strong>
                        {pastPicks.filter((p) => p.clients >= 2).length}
                      </strong>{" "}
                      picked across multiple clients
                    </span>
                    <span>
                      <strong>
                        {pastPicks.filter((p) => p.posted > 0).length}
                      </strong>{" "}
                      marked posted before
                    </span>
                    <span>
                      <strong>
                        {pastPicks.filter((p) => !p.total).length}
                      </strong>{" "}
                      new to the archive
                    </span>
                  </div>
                  <p>
                    Recent lists, similar team sizes and repeat clients carry
                    more weight. A shared agreement counts less than an
                    individual pick. These are selection patterns, not
                    attributed views.
                  </p>
                  {model.sources.slice(0, 4).map(({ r, size }) => {
                    const handles = Object.keys(r.members);
                    const overlap = handles.filter((h) =>
                      selectedHandles.has(h),
                    );
                    return (
                      <details key={r.title}>
                        <summary>
                          {r.title} · {overlap.length} of {size} included{" "}
                          {r.title === reference ? " · chosen reference" : ""}
                        </summary>
                        <progress
                          className="w-full"
                          max={size}
                          value={overlap.length}
                        />
                        <p>
                          Shared:{" "}
                          {overlap.map((h) => "@" + h).join(", ") || "None"}
                        </p>
                        <p>
                          Not selected:{" "}
                          {handles
                            .filter((h) => !selectedHandles.has(h))
                            .map((h) => "@" + h)
                            .join(", ") || "None"}
                        </p>
                      </details>
                    );
                  })}
                </div>
              )}
              {model && termsOk && (
                <div hidden={view !== "Pairings"}>
                  <RosterCompanions
                    history={history}
                    chosen={ds}
                    pool={pool}
                    room={room}
                    limit={tier.max}
                    fee={tier.fee}
                    fixed={tier.repost + other}
                    busy={busy}
                    onChange={editPicks}
                  />
                </div>
              )}
              <p>
                Draft only. Verify quote rates and shared agreements. Known
                bundle-only accounts are held out until grouped. No creator
                views credited.
              </p>
              {view === "Roster" && (
                <>
                  <input
                    placeholder="Find a selected creator"
                    aria-label="Filter selected creators"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {!selected.length && <p>No matching creators.</p>}
                  {selected.map((d) => (
                    <div className={styles.row} key={d.members[0].handle}>
                      <div>
                        {d.members.map((m) => {
                          const person = people.get(m.handle);
                          return (
                            <div className={styles.creator} key={m.handle}>
                              <Avatar
                                src={person?.picture ?? null}
                                alt={m.handle}
                                size={38}
                              />
                              <div>
                                <a
                                  target="_blank"
                                  rel="noreferrer"
                                  href={`/influencer/${encodeURIComponent(m.handle)}`}
                                >
                                  <strong>
                                    {person?.display || "@" + m.handle}
                                  </strong>{" "}
                                  {person?.display && "@" + m.handle} ↗
                                </a>
                                <details>
                                  <summary>Why selected</summary>
                                  <p>{m.reason}</p>
                                </details>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <span>
                        {usd(d.rate)}
                        {d.shared ? " total" : ""}
                      </span>
                      <button
                        disabled={busy}
                        onClick={() => editPicks(ds.filter((x) => x !== d))}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </>
              )}
              {view === "Add creators" && (
                <>
                  <h3>Other priced options</h3>
                  {!available.length && <p>No matching options.</p>}
                  <input
                    placeholder="Search handles"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {available.slice(0, 12).map((d) => (
                    <div className={styles.row} key={d.members[0].handle}>
                      <span>
                        {d.members.map((m) => "@" + m.handle).join(", ")}
                      </span>
                      <span>{usd(d.rate)}</span>
                      <button
                        disabled={
                          busy ||
                          !termsOk ||
                          cost + d.rate > room ||
                          n + d.members.length > tier.max
                        }
                        onClick={() => editPicks([...ds, d])}
                      >
                        Add
                      </button>
                    </div>
                  ))}
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
