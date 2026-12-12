import { describe, expect, test } from "bun:test";

import { SqliteCache } from "@src/shared/cache/sqlite-cache.ts";
import { openSqliteDatabase } from "@src/shared/database/sqlite.ts";

describe("SqliteCache", () => {
  test("stores JSON values and isolates namespaces", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 0,
    });
    const cache = new SqliteCache(database, () => 1_000);

    cache.set("weather", "makassar", { temperature: 30 }, 100);

    expect(cache.get<{ temperature: number }>("weather", "makassar")).toEqual({
      temperature: 30,
    });
    expect(cache.get("search", "makassar")).toBeUndefined();
  });

  test("replaces an existing value and expiration", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 0,
    });
    let now = 1_000;
    const cache = new SqliteCache(database, () => now);

    cache.set("weather", "makassar", { temperature: 30 }, 10);
    cache.set("weather", "makassar", { temperature: 31 }, 100);
    now = 1_011;

    expect(cache.get<{ temperature: number }>("weather", "makassar")).toEqual({
      temperature: 31,
    });
  });

  test("returns a miss and removes expired entries", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 0,
    });
    let now = 1_000;
    const cache = new SqliteCache(database, () => now);

    cache.set("weather", "makassar", { temperature: 30 }, 10);
    now = 1_010;

    expect(cache.get("weather", "makassar")).toBeUndefined();
    expect(
      database
        .query<{ count: bigint }, []>(
          "SELECT COUNT(*) AS count FROM cache_entries;",
        )
        .get(),
    ).toEqual({ count: 0n });
  });

  test("prunes expired keys across namespaces in bounded batches on write", () => {
    using database = openSqliteDatabase({ path: ":memory:", busyTimeoutMs: 0 });
    let now = 100;
    const cache = new SqliteCache(database, () => now);
    cache.set("news", "live", true, 100);
    for (let i = 0; i < 129; i++) cache.set("search", String(i), i, 1);
    now++;
    const expired = database.query(
      "SELECT count(*) AS count FROM cache_entries WHERE namespace = 'search'",
    );
    cache.set("weather", "today", true, 10);
    expect(expired.get()).toEqual({ count: 1n });
    cache.set("weather", "tomorrow", true, 10);
    expect(expired.get()).toEqual({ count: 0n });
    expect(cache.get<boolean>("news", "live")).toBe(true);
  });

  test("deletes entries explicitly", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 0,
    });
    const cache = new SqliteCache(database, () => 1_000);

    cache.set("weather", "makassar", { temperature: 30 }, 100);
    cache.delete("weather", "makassar");

    expect(cache.get("weather", "makassar")).toBeUndefined();
  });

  test("rejects invalid keys, TTLs, clocks, and values", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 0,
    });
    const cache = new SqliteCache(database, () => 1_000);

    expect(() => cache.set("", "key", {}, 1)).toThrow(
      "cache namespace must not be empty",
    );
    expect(() => cache.set("namespace", "", {}, 1)).toThrow(
      "cache key must not be empty",
    );
    expect(() => cache.set("namespace", "key", {}, 0)).toThrow(
      "cache TTL must be a positive safe integer",
    );
    expect(() => cache.set("namespace", "key", 1n, 1)).toThrow(
      "cache value must be JSON-serializable",
    );

    cache.set("namespace", "clock", {}, 1);
    const invalidClock = new SqliteCache(database, () => Number.NaN);
    expect(() => invalidClock.get("namespace", "clock")).toThrow(
      "cache clock must return a non-negative safe integer",
    );
  });
});
