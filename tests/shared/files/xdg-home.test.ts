import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { resolveXdgHome } from "@src/shared/files/xdg-home.ts";

test("Sharp cache ignores relative XDG paths and honors absolute ones", () => {
  const HOME = resolve("test-home");
  const cache = (XDG_CACHE_HOME: string) =>
    resolveXdgHome({ HOME, XDG_CACHE_HOME }, "XDG_CACHE_HOME");
  expect(cache("relative")).toBe(resolve(HOME, ".cache"));
  expect(cache(resolve("absolute"))).toBe(resolve("absolute"));
});
