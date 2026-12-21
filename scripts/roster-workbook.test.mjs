// node --experimental-strip-types scripts/roster-workbook.test.mjs [--openpyxl]
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { crc32 } from "node:zlib";
import { rosterWorkbook } from "../lib/roster-workbook.ts";

const member = (id, reason) => ({ handle: `test_${id}`, score: 1, reason });
const snapshot = {
  client: " =3+4 & <test> 🧪",
  domain: "example.invalid",
  category: "Other",
  tier: { name: "Synthetic", fee: 2001, repost: 100, min: 2, max: 4, aim: 3 },
  margin: 50,
  other: 400,
  deals: [
    { shared: true, rate: 300, members: [
      member(1, '=1+2</t></is></c><f>4</f>'),
      member(2, '\t+test,"quote"\nline\u0000\ud800'),
    ] },
    { shared: false, rate: 100, members: [member(3, "@test ⚡")] },
  ],
};
const original = structuredClone(snapshot);
const blob = rosterWorkbook(snapshot, 500);
assert.deepEqual(snapshot, original);
assert.ok(blob instanceof Blob);
assert.equal(blob.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
const bytes = Buffer.from(await blob.arrayBuffer());
const entries = new Map();
let p = 0;
while (bytes.readUInt32LE(p) === 0x04034b50) {
  const start = p + 30 + bytes.readUInt16LE(p + 26);
  const name = bytes.toString("utf8", p + 30, start);
  const end = start + bytes.readUInt32LE(p + 18);
  const data = bytes.subarray(start, end);
  assert.equal(crc32(data), bytes.readUInt32LE(p + 14));
  assert.doesNotMatch(data.toString(), /<f\b|TargetMode="External"/);
  entries.set(name, data.toString());
  p = end;
}
assert.equal(entries.size, 7);
assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50);
assert.equal(bytes.readUInt32LE(bytes.length - 6), p);
const roster = entries.get("xl/worksheets/sheet1.xml");
assert.match(roster, /t="inlineStr"><is><t xml:space="preserve">=1\+2&lt;/);
assert.match(roster, /r="E2"[^>]*t="n"><v>300<\/v>/);
assert.doesNotMatch(roster, /r="E3"/);
assert.match(roster, /r="E4"[^>]*t="n"><v>100<\/v>/);
assert.match(entries.get("xl/worksheets/sheet2.xml"), /Creator spend USD.*?<v>400<\/v>/);

// Optional independent reader check; no files, Python or workbook library needed by the app.
if (process.argv.includes("--openpyxl")) {
  const check = spawnSync("python3", ["-B", "-Werror", "-c", String.raw`
import io, sys, zipfile, openpyxl
stream = io.BytesIO(sys.stdin.buffer.read())
with zipfile.ZipFile(stream) as z:
    assert z.testzip() is None
wb = openpyxl.load_workbook(stream)
assert wb.sheetnames == ['Roster', 'Commercial summary']
r, s = wb.worksheets
assert r.freeze_panes == s.freeze_panes == 'A2'
assert r.auto_filter.ref == 'A1:F4'
assert all(c.data_type != 'f' and c.hyperlink is None for ws in wb for row in ws for c in row)
assert [x[:5] for x in list(r.values)[1:]] == [
    (1,'Shared','test_1','https://x.com/test_1',300),
    (1,'Shared','test_2','https://x.com/test_2',None),
    (2,'Individual','test_3','https://x.com/test_3',100)]
assert r['F2'].value == '=1+2</t></is></c><f>4</f>'
assert r['F3'].value == '\t+test,"quote"\nline\ufffd\ufffd'
assert r['F4'].value == '@test ⚡'
assert r['E2'].data_type == 'n' and '$' in r['E2'].number_format
assert s['B9'].number_format == '0%'
assert dict(list(s.values)[1:]) == {
    'Client':' =3+4 & <test> 🧪', 'Website':'example.invalid', 'Category':'Other',
    'Package':'Synthetic', 'Creators':3, 'Agreements':2, 'Fee USD':2001,
    'Target margin':0.5, 'Reposts USD':100, 'Reserve USD':400,
    'Creator budget USD':500, 'Creator spend USD':400, 'Remaining budget USD':100}
wb.close()
`], { input: bytes });
  if (check.error) throw check.error;
  assert.equal(check.status, 0, check.stderr.toString());
  console.log("openpyxl round trip passed");
}
console.log("Roster workbook checks passed");
