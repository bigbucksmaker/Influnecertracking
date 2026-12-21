import assert from "node:assert/strict";
import test from "node:test";
import { clientReport } from "../lib/client-report";
import { observe, type CommandData } from "../lib/command";
import { totals } from "../lib/execution";

function fixture(): CommandData {
  const secret = 'PRIVATE<img src="https://bad.invalid" onerror="alert()">';
  const selected = {
    key: "t:PRIVATE",
    campaign: "PRIVATE",
    post: "1234567890123456789",
    label: secret,
    active: false,
  };
  const windows = [0, 3600000].map((start) => ({
    id: `PRIVATE${start}`,
    start,
    end: start + 1000,
    live: false,
    interval: 60,
    checked: null,
  }));
  const counters = [0, 3600000].map((at) => ({
    at,
    views: at ? 4201 : 123,
    engagements: 31,
    likes: 12,
    replies: 6,
    reposts: 5,
    quotes: 7,
    bookmarks: 1,
  }));
  const terms = {
    originalSpend: 777777,
    client: secret,
    category: secret,
    domain: secret,
    target: "1.5M",
    fee: 777777,
    margin: 78,
    reserve: 777777,
    repost: 777777,
  };
  const stats = totals(terms, {
    expenses: 777777,
    deals: [
      {
        rate: 777777,
        paid: 777777,
        termsChecked: true,
        members: [
          {
            handle: secret,
            note: secret,
            status: "Confirmed",
            quote: secret,
            comment: secret,
          },
        ],
      },
    ],
  });
  const members = [
    {
      handle: "rosterprivate",
      quoteId: "987654321",
      status: "Confirmed" as const,
      quote: true,
      comment: true,
      shared: false,
    },
  ];
  const events = [
    {
      handle: "quoteprivate",
      at: 0,
      captured: 1,
      tracker: windows[0].id,
      id: "987654321",
      views: 777777,
      engagements: 777777,
    },
  ];
  return {
    now: 4000000,
    choices: [selected],
    selected,
    windows,
    launch: null,
    post: { text: secret, name: secret, author: "public_01", published: 0 },
    ops: { terms, stats, zone: secret, expenses: 777777, members },
    opsUnavailable: false,
    observations: observe(windows, counters, events, members, 4000000),
  };
}

test("only public counters and counts survive; confirmed is not the financial total", () => {
  const html = clientReport(fixture());
  for (const allowed of [
    "1234567890123456789",
    "@public_01",
    "1,500,000",
    "4,201",
    "Likes</dt><dd>12",
    "Delivered</dt><dd>1",
    "Confirmed</dt><dd>1",
    "Campaign-wide",
    "not verified",
    "1 unique quote",
    "Observation gap",
    "1970-01-01 01:00:00",
  ])
    assert.ok(html.includes(allowed), allowed);
  assert.doesNotMatch(
    html,
    /private|777,?777|987654321|1\.5M|https?:|<script|<img|<link|\b(?:href|src)=/i,
  );
});

test("malformed fields never become markup or arbitrary text", () => {
  const data = fixture();
  const attack = "</style><script>PRIVATE</script>";
  data.post!.author = attack;
  data.ops!.terms.target = attack;
  Object.assign(data.ops!.stats, { accepted: attack });
  Object.assign(data.observations.points[1], { likes: attack });
  assert.doesNotMatch(clientReport(data), /PRIVATE|<script|View goal|@public/);
  data.selected!.post = attack;
  assert.throws(() => clientReport(data));
});

test("no per-post goal for multiple posts; no delivery without operations", () => {
  const data = fixture();
  data.choices.push({ ...data.selected!, key: "t:other", post: "42" });
  assert.doesNotMatch(clientReport(data), /View goal|1,500,000/);
  data.ops = null;
  const html = clientReport(data);
  assert.doesNotMatch(html, /delivered|confirmed|campaign-wide/i);
  assert.match(html, /1 unique quote/);
});

test("reject live, empty or untracked exports and exclude out-of-window counters", () => {
  const data = fixture();
  data.windows[0].live = true;
  assert.throws(() => clientReport(data));
  data.windows[0].live = false;
  data.observations.points.push({
    ...data.observations.points[0],
    at: 5000,
    views: 888888,
  });
  assert.doesNotMatch(clientReport(data), /888,?888/);
  assert.throws(() => clientReport({ ...data, selected: null }));
  assert.throws(() => clientReport({ ...data, windows: [] }));
  data.observations.points = [];
  assert.throws(() => clientReport(data));
});
