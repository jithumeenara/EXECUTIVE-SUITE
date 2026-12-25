import { describe, expect, it } from "vitest";
import { fitSize, jpegName, shouldShrink } from "@/lib/shrink-photo";

const MB = 1024 * 1024;

describe("shouldShrink", () => {
  it("shrinks a big picture and a type the server does not take", () => {
    expect(shouldShrink("image/jpeg", 6 * MB, 5 * MB)).toBe(true);
    expect(shouldShrink("image/heic", 1 * MB, 5 * MB)).toBe(true);
    expect(shouldShrink("image/heif", 1 * MB, 5 * MB)).toBe(true);
  });
  it("leaves a small accepted picture, a PDF and an unknown type alone", () => {
    expect(shouldShrink("image/jpeg", 5 * MB, 5 * MB)).toBe(false);
    expect(shouldShrink("image/png", 100, 5 * MB)).toBe(false);
    expect(shouldShrink("application/pdf", 9 * MB, 5 * MB)).toBe(false);
    expect(shouldShrink("", 9 * MB, 5 * MB)).toBe(false);
  });
});

describe("fitSize", () => {
  it("keeps the shape and limits the longer side", () => {
    expect(fitSize(6000, 4000)).toEqual({ width: 3000, height: 2000 });
    expect(fitSize(3000, 9000)).toEqual({ width: 1000, height: 3000 });
  });
  it("never enlarges", () => {
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it("never gives zero for a thin picture, and nothing for no size", () => {
    expect(fitSize(30000, 1)).toEqual({ width: 3000, height: 1 });
    expect(fitSize(0, 10)).toEqual({ width: 0, height: 0 });
    expect(fitSize(NaN, 10)).toEqual({ width: 0, height: 0 });
  });
});

describe("jpegName", () => {
  it("swaps the ending", () => {
    expect(jpegName("IMG_1.HEIC")).toBe("IMG_1.jpg");
    expect(jpegName("a.b.png")).toBe("a.b.jpg");
    expect(jpegName("noext")).toBe("noext.jpg");
    expect(jpegName("")).toBe("photo.jpg");
  });
});
