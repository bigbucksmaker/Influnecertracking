import { goal, type CommandData } from "./command";

const valid = (value: number) => Number.isSafeInteger(value) && value >= 0;
const count = (value: number) =>
  valid(value) ? value.toLocaleString("en-US") : "—";
const stamp = (time: number) =>
  new Date(time).toISOString().slice(0, 23).replace("T", " ");

/** Return a standalone document. Never interpolate a tracker label or serialize source data. */
export function clientReport(data: CommandData): string {
  const { selected, windows, post, observations } = data;
  const id = selected?.post;
  if (
    !post ||
    typeof id !== "string" ||
    !/^[0-9]+$/.test(id) ||
    selected?.active !== false ||
    !selected.key.startsWith("t:") ||
    observations.live !== false ||
    windows.some((w) => w.live !== false)
  )
    throw new Error("Select a stopped post tracker.");

  // Keep observe()'s discontinuities, and fail closed on out-of-window samples.
  const points = observations.points.filter(
    (p) =>
      valid(p.at) &&
      p.at <= 8640000000000000 &&
      valid(p.views) &&
      valid(p.engagements) &&
      windows.some(
        (w) =>
          valid(w.start) && valid(w.end) && w.start <= p.at && p.at <= w.end,
      ),
  );
  const last = points.at(-1);
  if (!last) throw new Error("No observed counters in the tracking window.");

  const author =
    typeof post.author === "string" && /^[a-zA-Z0-9_]{1,15}$/.test(post.author)
      ? `@${post.author} · `
      : "";
  const ops = data.opsUnavailable ? null : data.ops;
  const linked = data.choices.filter((c) => c.campaign === selected.campaign);
  const target =
    selected.campaign &&
    linked.length === 1 &&
    linked[0].post === id &&
    typeof ops?.terms.target === "string"
      ? goal(ops.terms.target)
      : null;
  const peak = points.reduce((max, p) => Math.max(max, p.views), 1);
  const rows = points
    .map((p, i) => {
      const gap =
        i && p.breakBefore
          ? '<tr class="gap"><td colspan="3">Observation gap or counter reset</td></tr>'
          : "";
      return `${gap}<tr><td>${stamp(p.at)}</td><td><span><i style="width:${((100 * p.views) / peak).toFixed(2)}%"></i></span>${count(p.views)}</td><td>${count(p.engagements)}</td></tr>`;
    })
    .join("");
  const metric = (name: string, value: number) =>
    `<div><dt>${name}</dt><dd>${count(value)}</dd></div>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Launch report · ${id}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#eef3f2;color:#152f38;font:14px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:900px;margin:4vw auto;background:white;padding:clamp(18px,5vw,60px);border-top:6px solid #007467}
header{border-bottom:1px solid #a6bcb9;padding-bottom:16px}small,dt,th{font-size:11px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;color:#42605f}
small{color:#007467}h1{font:normal clamp(36px,6vw,58px)/1.1 Georgia,serif;letter-spacing:-.04em;margin:8px 0}
h2{font-size:17px;margin:24px 0 4px}p{color:#496063;margin:4px 0 10px;font-size:13px}
dl{display:flex;flex-wrap:wrap;gap:14px;margin:12px 0}dl div{flex:1 0 auto}dd{font-size:21px;font-weight:600;margin:0;letter-spacing:-.035em}
.hero{padding:18px;background:#eaf6f2;color:#005c52;border-left:3px solid #007467;margin-top:20px}.hero dd{font-size:30px}
section{border-bottom:1px solid #d8e4e1;padding-bottom:6px}table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:right;padding:7px 0;border-bottom:1px solid #d8e4e1}th:first-child,td:first-child{text-align:left}th{border-bottom:2px solid #42605f}
span{width:45%;float:left;margin-top:8px}i{display:block;border-bottom:4px solid #43a395}.gap td{font-size:12px;color:#834618;border-bottom:1px dashed #b77846;font-style:italic}
@media (max-width:600px){span{display:none}main{margin:0}table{font-size:11px}th{font-size:9px}th,td{padding:6px 3px;overflow-wrap:anywhere}}
@page{margin:16mm} @media print{body{background:white}main{margin:0;padding:12px 0;max-width:none}header,section,tr,dl{break-inside:avoid}h2,p,.gap,thead{break-after:avoid}thead{display:table-header-group}td{padding:4px 0}}
</style></head><body><main>
<header><small>Post performance · Tracking complete</small><h1>Launch report</h1>
<strong>${author}Post ${id}</strong></header>
<section><h2>Last observation</h2><p>${stamp(last.at)} UTC · Cumulative main post counters, not gains during tracking.</p>
<dl class="hero">${metric("Views", last.views)}${metric("Engagements", last.engagements)}${target ? metric("View goal", target) : ""}</dl>
<dl>${metric("Likes", last.likes)}${metric("Reposts", last.reposts)}${metric("Replies", last.replies)}${metric("Quotes", last.quotes)}${metric("Bookmarks", last.bookmarks)}</dl></section>
<section><h2>Quote discovery</h2><p>${count(observations.events.length)} unique quote posts discovered · ${count(observations.events.filter((e) => e.inWindow).length)} published during tracking. Discovery may be incomplete.</p>
${ops ? `<h2>Campaign-wide delivery</h2><p>Reported for the full campaign, not verified by quote detection.</p><dl>${metric("Delivered", ops.stats.done)}${metric("Confirmed", ops.stats.accepted)}</dl>` : ""}</section>
<h2>Observation timeline</h2><p>Only recorded readings are shown. Bars compare views with the highest observed count.</p>
<table><thead><tr><th scope="col">Recorded at (UTC)</th><th scope="col">Views</th><th scope="col">Engagements</th></tr></thead><tbody>${rows}</tbody></table>
</main></body></html>`;
}
