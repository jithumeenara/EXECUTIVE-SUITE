import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

// public/sw.js runs in the browser: its path check is tried here with a stand-in for `self`.
const self = { addEventListener: () => undefined, location: { origin: "https://office.example" } };
const safePath = runInNewContext(`${readFileSync("public/sw.js", "utf8")}; safePath`, { self, URL }) as (v: unknown) => string;

test("a phone alert opens only this app", () => {
  expect(safePath("/?tab=answers")).toBe("/?tab=answers");
  for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example/x", "javascript:alert(1)", "http://[", null, 5]) expect(safePath(bad), JSON.stringify(bad)).toBe("/");
});
