import { describe, expect, it } from "vitest";
import { crc32, inflateRawSync } from "node:zlib";
import { columnName, sheetName, toXlsx, workbookParts } from "@/lib/xlsx";

/** Reads a zip made by `zip()` back into its files, checking each CRC. */
function unzip(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const start = local + 30 + buf.readUInt16LE(local + 26);
    const raw = inflateRawSync(buf.subarray(start, start + size));
    expect(crc32(raw)).toBe(crc);
    out.set(name, raw.toString("utf8"));
    p += 46 + nameLen;
  }
  return out;
}

describe("xlsx", () => {
  it("names columns like Excel", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("makes tab names Excel accepts, once each", () => {
    const taken = new Set<string>();
    expect(sheetName("Money: Dec/2026", taken)).toBe("Money  Dec 2026");
    expect(sheetName("money  dec 2026", taken)).toBe("money  dec 2026 (2)");
    expect(sheetName("x".repeat(40), new Set()).length).toBe(31);
    expect(sheetName("  ", new Set())).toBe("Sheet");
  });

  it("is a zip with the workbook parts, and every CRC is right", () => {
    const files = unzip(toXlsx([{ name: "Programmes", rows: [["Date", "Title", "Amount"], ["2026-12-17", "Visit", 1250.5]] }]));
    expect([...files.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('<c r="C2"><v>1250.5</v></c>');
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Date</t></is></c>');
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="Programmes" sheetId="1" r:id="rId1"/>');
  });

  it("keeps text as text: a formula, markup and Malayalam come out as typed", () => {
    const sheet = workbookParts([{ name: "A", header: false, rows: [["=HYPERLINK(\"http://x\")", "<b>&", "തിരുവനന്തപുരം", "a\u0007b"]] }]).at(-1)![1];
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("=HYPERLINK(&quot;http://x&quot;)");
    expect(sheet).toContain("&lt;b&gt;&amp;");
    expect(sheet).toContain("തിരുവനന്തപുരം");
    expect(sheet).toContain(">ab<");
    expect(sheet).not.toContain('s="1"');
  });

  it("leaves empty cells and odd numbers out", () => {
    const sheet = workbookParts([{ name: "A", rows: [["a", null, undefined, "", Number.NaN, 0]] }]).at(-1)![1];
    expect(sheet).toContain('<c r="F1" s="1"><v>0</v></c>');
    expect(sheet).not.toContain('r="B1"');
    expect(sheet).not.toContain('r="E1"');
  });

  it("gives the same bytes for the same sheets, and a workbook with no sheets still opens", () => {
    const s = [{ name: "A", rows: [["x"]] }];
    expect(toXlsx(s).equals(toXlsx(s))).toBe(true);
    expect(unzip(toXlsx([])).has("xl/worksheets/sheet1.xml")).toBe(true);
  });
});
