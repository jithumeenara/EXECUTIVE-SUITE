import { describe, expect, it } from "vitest";
import { installWay, saidLater } from "@/lib/install";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const way = (ua: string, x: Partial<Parameters<typeof installWay>[0]> = {}) => installWay({ ua, standalone: false, canAsk: false, touchPoints: 5, ...x });

describe("install as an app", () => {
  it("knows how this device does it", () => {
    expect(way(IPHONE)).toBe("ios");
    expect(way(MAC)).toBe("ios"); // an iPad
    expect(way(MAC, { touchPoints: 0 })).toBe("none");
    expect(way(ANDROID)).toBe("android");
    expect(way(ANDROID, { canAsk: true })).toBe("ask");
    for (const ua of [IPHONE, ANDROID]) expect(way(ua, { standalone: true, canAsk: true })).toBe("in");
  });
  it("is quiet for two weeks after Later", () => {
    const now = Date.UTC(2026, 11, 30);
    expect(saidLater(String(now - 13 * 86_400_000), now)).toBe(true);
    expect(saidLater(String(now - 15 * 86_400_000), now)).toBe(false);
    for (const bad of [null, "", "x"]) expect(saidLater(bad, now)).toBe(false);
  });
});
