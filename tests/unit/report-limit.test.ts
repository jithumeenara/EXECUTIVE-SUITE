import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { takeDownload } = await import("@/server/report-limit");

describe("downloads of a report", () => {
  it("allows 20 a minute for one login, then refuses; another login and the next minute are free", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 20; i++) expect(takeDownload("login-a", t0 + i), String(i)).toBe(true);
    expect(takeDownload("login-a", t0 + 30)).toBe(false);
    expect(takeDownload("login-b", t0 + 30)).toBe(true);
    expect(takeDownload("login-a", t0 + 60_100)).toBe(true);
  });
});
