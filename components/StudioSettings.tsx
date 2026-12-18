"use client";
import { useState } from "react";
import type { Policy, Tier } from "@/lib/studio";
import css from "./Studio.module.css";
const handles = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((x) => x.toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
const empty: Policy = {
  tiers: [],
  signals: {},
  shared: [],
  hardware: [],
  margins: { min: 0, initial: 0, max: 100 },
  agreements: [],
};
const fields = ["fee", "high", "repost", "min", "aim", "max"] as const;
const columns = [
  "Package",
  "Fee",
  "Upper fee",
  "Reposts",
  "Min",
  "Target",
  "Max",
];
const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
export default function StudioSettings({
  initial,
  version,
}: {
  initial: Policy | null;
  version: number;
}) {
  const [p, set] = useState(initial ?? empty),
    [rev, setRev] = useState(version),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const [signals, setSignals] = useState(
    Object.entries(p.signals)
      .map(([h, v]) => `${h}: ${v}`)
      .join("\n"),
  );
  const [shared, setShared] = useState(p.shared.join(", ")),
    [hardware, setHardware] = useState(p.hardware.join(", "));
  const [rules, editRules] = useState(
    Object.entries(p.booking ?? {})
      .map(([h, v]) => `${h} ${v}`)
      .join("\n"),
  );
  const agreements = p.agreements ?? [];
  const update = (i: number, d: Partial<Tier>) =>
    set({ ...p, tiers: p.tiers.map((t, j) => (i === j ? { ...t, ...d } : t)) });
  async function save(policy: unknown) {
    wait(true);
    say("Saving...");
    try {
      const res = await fetch("/api/studio/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: rev, policy }),
      });
      const x = await res.json();
      if (!res.ok) throw Error(x.error);
      setRev(x.version);
      say("Saved. Reopen Studio to use the new settings.");
      return true;
    } catch (e) {
      say(e instanceof Error ? e.message : "Save failed");
      return false;
    } finally {
      wait(false);
    }
  }
  function apply() {
    const entries = signals
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => {
        const i = l.indexOf(":");
        return [
          i < 1 ? "" : l.slice(0, i).trim().replace(/^@/, "").toLowerCase(),
          l.slice(i + 1).trim(),
        ];
      });
    if (
      entries.some(([h, v]) => !h || !v) ||
      new Set(entries.map((x) => x[0])).size !== entries.length
    ) {
      say("Use one unique handle: reason per line.");
      return;
    }
    const booking: NonNullable<Policy["booking"]> = {};
    for (const row of rules.split("\n").filter((l) => l.trim())) {
      const [h, value, extra] = row
        .trim()
        .toLowerCase()
        .replace(/^@/, "")
        .split(/\s+/);
      if (!/^[a-z0-9_]{1,15}$/.test(h) || h in booking || extra) {
        say("Check duplicate or malformed booking row: " + row);
        return;
      }
      if (
        value === "review" ||
        value === "confirm" ||
        value === "unavailable" ||
        value === "bundle"
      )
        booking[h] = value;
      else if (/^[1-9]\d{0,6}$/.test(value) && Number(value) <= 1000000)
        booking[h] = Number(value);
      else {
        say("Invalid booking rule for @" + h);
        return;
      }
      if (
        typeof booking[h] === "number" &&
        (handles(shared).includes(h) ||
          agreements.some((a) => a.handles.includes(h)))
      ) {
        say(
          `Remove @${h} from shared agreements before approving a solo quote.`,
        );
        return;
      }
    }
    void save({
      ...p,
      booking,
      signals: Object.fromEntries(entries),
      shared: handles(shared),
      hardware: handles(hardware),
    });
  }
  return (
    <div className={css.root}>
      <a href="/studio">Back to Campaign Studio</a>
      <header className="intro">
        <h1>Campaign settings</h1>
        <p>
          Workspace defaults · Revision {rev}. Only admins can edit. Team
          members can see these settings in the planner.
        </p>
      </header>
      <nav className={css.jump}>
        {["History", "Packages", "Agreements", "Preferences"].map((t) => (
          <a key={t} href={"#" + t}>
            {t}
          </a>
        ))}
      </nav>
      <fieldset disabled={busy} onChange={() => say("Unsaved changes")}>
        <section id="History">
          <h2>Campaign history</h2>
          <p>
            {p.history?.length ?? 0} lists ·{" "}
            {new Set(p.history?.map((r) => r.client)).size} clients. Import a
            reviewed history file to replace only this section. No changes until
            you save.
          </p>
          <input
            type="file"
            accept=".json"
            aria-label="Load roster history"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                if (f.size > 210000) throw Error();
                const data: unknown = JSON.parse(await f.text());
                if (
                  !Array.isArray(data) ||
                  !data.length ||
                  data.length > 300 ||
                  !data.every(
                    (r) =>
                      typeof r?.title === "string" &&
                      typeof r.client === "string" &&
                      typeof r.category === "string" &&
                      r.members &&
                      typeof r.members === "object" &&
                      !Array.isArray(r.members),
                  )
                )
                  throw Error();
                set((old) => ({ ...old, history: data }));
                say(`${data.length} campaigns staged. Review and save below.`);
              } catch {
                say("Select a nonempty roster history JSON file under 210 KB.");
              }
            }}
          />
          {p.history?.length ? (
            <details>
              <summary>Review imported lists</summary>
              <p>
                Dates and categories are working labels. Remove the date if
                uncertain. Remove drafts or duplicate campaigns before saving.
              </p>
              {p.history.map((r, i) => (
                <div className={css.line} key={r.title + i}>
                  <strong>
                    {r.title} · {Object.keys(r.members).length}
                  </strong>
                  <input
                    aria-label={"Date for " + r.title}
                    type="date"
                    value={r.date ?? ""}
                    onChange={(e) =>
                      set({
                        ...p,
                        history: p.history?.map((h, j) =>
                          j === i
                            ? { ...h, date: e.target.value || undefined }
                            : h,
                        ),
                      })
                    }
                  />
                  <select
                    aria-label={"Category for " + r.title}
                    value={r.category}
                    onChange={(e) =>
                      set({
                        ...p,
                        history: p.history?.map((h, j) =>
                          j === i ? { ...h, category: e.target.value } : h,
                        ),
                      })
                    }
                  >
                    {["Hardware", "Frontier AI", "Software", "Other"].map(
                      (c) => (
                        <option key={c}>{c}</option>
                      ),
                    )}
                  </select>
                  <button
                    onClick={() =>
                      set({
                        ...p,
                        history: p.history?.filter((_, j) => i !== j),
                      })
                    }
                  >
                    Remove list
                  </button>
                </div>
              ))}
            </details>
          ) : null}
        </section>
        {!rev && (
          <section>
            <h2>First setup</h2>
            <p>
              Import the private policy file once, or enter the terms below.
            </p>
            <input
              aria-label="Import policy"
              type="file"
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (
                  !f ||
                  !confirm(
                    "Import and save this policy as the workspace defaults?",
                  )
                )
                  return;
                try {
                  if (f.size > 250000) throw Error();
                  if (await save(JSON.parse(await f.text()))) location.reload();
                } catch {
                  say("Choose a valid policy JSON file under 250 KB.");
                }
              }}
            />
          </section>
        )}
        <section id="Packages">
          <h2>Amplification margin</h2>
          <div className={css.line}>
            {(["min", "initial", "max"] as const).map((k) => (
              <label key={k}>
                {k === "initial"
                  ? "Default"
                  : k === "min"
                    ? "Minimum"
                    : "Maximum"}{" "}
                %
                <input
                  type="number"
                  value={p.margins[k]}
                  onChange={(e) =>
                    set({
                      ...p,
                      margins: { ...p.margins, [k]: +e.target.value },
                    })
                  }
                />
              </label>
            ))}
          </div>
          <h2>Packages</h2>
          <p>Creator budget at default margin, before other direct costs.</p>
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  {columns.concat("Available", "").map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.tiers.map((t, i) => (
                  <tr key={i}>
                    <td>
                      <input
                        aria-label="Package"
                        className="w-28"
                        value={t.name}
                        onChange={(e) => update(i, { name: e.target.value })}
                      />
                    </td>
                    {fields.map((k, j) => (
                      <td key={k}>
                        <input
                          aria-label={columns[j + 1]}
                          className={j < 3 ? "w-28" : "w-20"}
                          type="number"
                          value={t[k] ?? ""}
                          onChange={(e) =>
                            update(i, {
                              [k]:
                                k === "high" && !e.target.value
                                  ? undefined
                                  : +e.target.value,
                            })
                          }
                        />
                      </td>
                    ))}
                    <td>
                      {money(
                        Math.floor((t.fee * (100 - p.margins.initial)) / 100) -
                          t.repost,
                      )}
                    </td>
                    <td>
                      <button
                        onClick={() =>
                          set({
                            ...p,
                            tiers: p.tiers.filter((_, j) => i !== j),
                          })
                        }
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={() =>
              set({
                ...p,
                tiers: [
                  ...p.tiers,
                  { name: "", fee: 0, repost: 0, min: 1, aim: 1, max: 1 },
                ],
              })
            }
          >
            Add package
          </button>
        </section>
        <section id="Agreements">
          <h2>Bundle agreements</h2>
          <p>
            One fee for all handles. These accounts are held out of individual
            picks.
          </p>
          {agreements.map((a, i) => {
            const change = (d: Partial<typeof a>) =>
              set({
                ...p,
                agreements: agreements.map((b, j) =>
                  j === i ? { ...b, ...d } : b,
                ),
              });
            return (
              <div key={i} className={css.line}>
                <label>
                  Vendor or creator
                  <input
                    value={a.vendor}
                    onChange={(e) => change({ vendor: e.target.value })}
                  />
                </label>
                <label>
                  Total USD
                  <input
                    type="number"
                    value={a.rate}
                    onChange={(e) => change({ rate: +e.target.value })}
                  />
                </label>
                <label>
                  Handles
                  <input
                    defaultValue={a.handles.join(" ")}
                    key={agreements.length}
                    onChange={(e) =>
                      change({ handles: handles(e.target.value) })
                    }
                  />
                </label>
                <button
                  onClick={() =>
                    set({
                      ...p,
                      agreements: agreements.filter((_, j) => i !== j),
                    })
                  }
                >
                  Remove
                </button>
              </div>
            );
          })}
          <button
            onClick={() =>
              set({
                ...p,
                agreements: [
                  ...agreements,
                  { vendor: "", rate: 0, handles: [] },
                ],
              })
            }
          >
            Add agreement
          </button>
        </section>
        <section>
          <h2>Booking eligibility</h2>
          <p>
            One rule per line. Enter a handle followed by the approved solo
            quote in whole USD, or a status: bundle (registered agreement only),
            confirm (price pending), review (agreement pending), unavailable.
            Pending and unavailable accounts cannot be used even in bundles.
            Updating a quote requires fresh approval.
          </p>
          <label>
            Private booking rules
            <textarea
              rows={7}
              placeholder={"example 500\nsecond review"}
              value={rules}
              onChange={(e) => editRules(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!p.requireApproval}
              onChange={(e) => set({ ...p, requireApproval: e.target.checked })}
            />{" "}
            Only approved quotes and registered agreements
          </label>
          <p>
            {p.requireApproval
              ? "Unlisted accounts cannot be used individually. Check package coverage before saving."
              : "Unlisted priced accounts remain available for planning. Shared-only restrictions still apply."}
          </p>
        </section>
        <section id="Preferences">
          <h2>Creator preferences</h2>
          <label>
            Selection signals, one handle: reason per line
            <textarea
              rows={6}
              value={signals}
              onChange={(e) => setSignals(e.target.value)}
            />
          </label>
          <label>
            Hardware examples
            <textarea
              value={hardware}
              onChange={(e) => setHardware(e.target.value)}
            />
          </label>
          <label>
            Other bundle-only accounts
            <textarea
              value={shared}
              onChange={(e) => setShared(e.target.value)}
            />
          </label>
        </section>
        <div className="sticky bottom-0 bg-bg py-2 flex items-center gap-4">
          <button onClick={apply}>Save settings</button>
          <span role="status">{msg}</span>
        </div>
      </fieldset>
    </div>
  );
}
