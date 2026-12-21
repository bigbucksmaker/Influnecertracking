import type { Snapshot } from "./studio";

const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const pkg = "http://schemas.openxmlformats.org/package/2006";

// Small, uncompressed ZIP32 archive. All paths are fixed ASCII; data is UTF-8.
function archive(files: Record<string, string>): Blob {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([path, xml]) => {
    const name = encoder.encode(path);
    const data = encoder.encode(xml);
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return { name, data, crc: ~crc };
  });
  const size = entries.reduce((n, e) => n + 30 + 46 + 2 * e.name.length + e.data.length, 22);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let pos = 0;
  function u16(n: number) {
    view.setUint16(pos, n, true);
    pos += 2;
  }
  function u32(n: number) {
    view.setUint32(pos, n, true);
    pos += 4;
  }
  function put(chunk: Uint8Array) {
    bytes.set(chunk, pos);
    pos += chunk.length;
  }
  function header(e: (typeof entries)[number], offset?: number) {
    if (offset === undefined) u32(0x04034b50);
    else {
      u32(0x02014b50);
      u16(20); // made by
    }
    u16(20); // version needed
    u16(0); // flags
    u16(0); // stored
    u16(0); // midnight
    u16(33); // 1980-01-01
    u32(e.crc);
    u32(e.data.length);
    u32(e.data.length);
    u16(e.name.length);
    u16(0); // no extra fields
    if (offset !== undefined) {
      pos += 10; // no comment, disk or attributes (zero-initialized)
      u32(offset);
    }
    put(e.name);
  }
  const offsets = entries.map((entry) => {
    const start = pos;
    header(entry);
    put(entry.data);
    return start;
  });
  const directory = pos;
  entries.forEach((entry, i) => header(entry, offsets[i]));
  const length = pos - directory;
  u32(0x06054b50);
  u32(0); // single disk
  u16(entries.length);
  u16(entries.length);
  u32(length);
  u32(directory);
  u16(0);
  return new Blob([bytes], { type: mime });
}

// Only inline strings, never formula nodes, hyperlinks or external relationships.
function escapeText(value: string) {
  return value.slice(0, 32767)
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "\uFFFD")
    .replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_") // literal Excel escape
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;");
}

const styles = `<styleSheet xmlns="${main}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF174B50"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5">
<xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>
<xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/>
<xf xfId="0" numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>
<xf xfId="0" numFmtId="9" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>
<xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment wrapText="1"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

type Cell = string | number | null | { value: number; style: 2 | 3 };
const usd = (value: number): Cell => ({ value, style: 2 });

function sheet(rows: Cell[][], widths: number[], filter = false) {
  const col = (i: number) => String.fromCharCode(65 + i);
  const range = `A1:${col(widths.length - 1)}${rows.length}`;
  const columns = widths.map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
  ).join("");
  const data = rows.map((row, i) => {
    const cells = row.map((cell, j) => {
      if (cell === null) return "";
      const ref = `${col(j)}${i + 1}`;
      if (typeof cell === "string")
        return `<c r="${ref}" s="${i ? 4 : 1}" t="inlineStr"><is><t xml:space="preserve">${escapeText(cell)}</t></is></c>`;
      const { value, style } = typeof cell === "number" ? { value: cell, style: 0 } : cell;
      return `<c r="${ref}" s="${style}" t="n"><v>${value}</v></c>`;
    }).join("");
    return `<row r="${i + 1}"${i ? "" : ' ht="22" customHeight="1"'}>${cells}</row>`;
  }).join("");
  return `<worksheet xmlns="${main}"><dimension ref="${range}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${columns}</cols><sheetData>${data}</sheetData>${filter ? `<autoFilter ref="${range}"/>` : ""}</worksheet>`;
}

/** Export a validated private draft, with the creator budget supplied by budget(). */
export function rosterWorkbook(s: Snapshot, room: number): Blob {
  const roster: Cell[][] = [["Deal ID", "Agreement", "Handle", "Profile", "Deal cost USD (once)", "Reason"]];
  let cost = 0;
  s.deals.forEach((deal, i) => {
    cost += deal.rate;
    deal.members.forEach((member, j) => {
      roster.push([
        i + 1, deal.shared ? "Shared" : "Individual", member.handle,
        `https://x.com/${member.handle}`, j === 0 ? usd(deal.rate) : null, member.reason,
      ]);
    });
  });
  const summary: Cell[][] = [
    ["Commercial summary", "Private draft"],
    ["Client", s.client], ["Website", s.domain], ["Category", s.category], ["Package", s.tier.name],
    ["Creators", roster.length - 1], ["Agreements", s.deals.length],
    ["Fee USD", usd(s.tier.fee)], ["Target margin", { value: s.margin / 100, style: 3 }],
    ["Reposts USD", usd(s.tier.repost)], ["Reserve USD", usd(s.other)],
    ["Creator budget USD", usd(room)], ["Creator spend USD", usd(cost)],
    ["Remaining budget USD", usd(room - cost)],
  ];
  return archive({
    "[Content_Types].xml": `<Types xmlns="${pkg}/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="${mime}.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${[1, 2].map(i => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Roster" sheetId="1" r:id="rId1"/><sheet name="Commercial summary" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pkg}/relationships">
${[1, 2].map(i => `<Relationship Id="rId${i}" Type="${rel}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}
<Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": sheet(roster, [13, 18, 20, 37, 26, 70], true),
    "xl/worksheets/sheet2.xml": sheet(summary, [29, 48]),
  });
}
