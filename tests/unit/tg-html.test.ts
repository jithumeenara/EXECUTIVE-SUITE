import { describe, expect, it } from "vitest";
import { b, esc, fitLines, i, plainOf } from "@/lib/tg-html";

describe("Telegram HTML", () => {
  it("escapes what people typed, so a title cannot add a link or bold text", () => {
    expect(esc(`<a href="https://x.example">Tom & Jerry</a>`)).toBe(`&lt;a href="https://x.example"&gt;Tom &amp; Jerry&lt;/a&gt;`);
    expect(b("A < B")).toBe("<b>A &lt; B</b>");
    expect(i("x & y")).toBe("<i>x &amp; y</i>");
  });

  it("turns HTML back into the same plain text (sent when Telegram refuses the HTML)", () => {
    expect(plainOf(`<b>09:00</b>  Tom &amp; Jerry &lt;3`)).toBe("09:00  Tom & Jerry <3");
    expect(plainOf(esc("&amp; stays as typed"))).toBe("&amp; stays as typed");
  });

  it("cuts a long message at whole lines, so no tag is left open", () => {
    const lines = Array.from({ length: 300 }, (_, n) => `<b>${n}</b> ${"x".repeat(30)}`);
    const text = fitLines(lines, 4096, "… more");
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(text.endsWith("\n… more")).toBe(true);
    expect(text.split("\n").slice(0, -1).every((l) => /^<b>\d+<\/b> x+$/.test(l))).toBe(true);
    expect(fitLines(["a", "b"], 4096, "…")).toBe("a\nb");
  });
});
