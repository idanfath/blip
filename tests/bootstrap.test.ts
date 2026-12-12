import { Database } from "bun:sqlite";
import { describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { createBlip } from "@src/bootstrap.ts";
import { createAppConfig } from "@src/config/index.ts";
import { MarkItDownProvider } from "@src/services/parser/index.ts";
import { openSqliteDatabase } from "@src/shared/database/sqlite.ts";

const catalog = { provider: "deepgram", route: "flux" } as const;

function cacheConfig() {
  const root = Bun.env.XDG_DATA_HOME;
  if (!root) throw new Error("missing test data directory");
  return createAppConfig({ XDG_DATA_HOME: join(root, crypto.randomUUID()) });
}

describe("createBlip", () => {
  test("checks MarkItDown once when parser selection first needs it", async () => {
    using available = spyOn(
      MarkItDownProvider.prototype,
      "isAvailable",
    ).mockReturnValue(false);
    const blip = createBlip(cacheConfig());
    try {
      const inputPath = "report.pdf";
      await expect(
        blip.parser.parse({ inputPath, provider: "llamaparse" }),
      ).rejects.toThrow("parser provider is not configured: llamaparse");
      expect(available).not.toHaveBeenCalled();

      await expect(blip.parser.parse({ inputPath })).rejects.toThrow(
        "no parser providers are configured",
      );
      await expect(
        blip.parser.parse({ inputPath, provider: "markitdown" }),
      ).rejects.toThrow("parser provider is not configured: markitdown");
      expect(available).toHaveBeenCalledTimes(1);
    } finally {
      blip.close();
    }
  });

  test("unrelated work and closing an unused cache leave SQLite unopened", async () => {
    const config = cacheConfig();
    const blip = createBlip(config);
    await blip.qr.generate({ content: "offline" });
    blip.close();
    blip.close();

    await expect(blip.textToSpeech.listModels(catalog)).rejects.toThrow(
      "cache is closed",
    );
    expect(existsSync(config.database.path)).toBe(false);
  });

  test("fresh requests reject before provider calls after close", async () => {
    const config = cacheConfig();
    config.search.serper.apiKey = "fixture";
    const blip = createBlip(config);
    using search = spyOn(blip.search.serper, "search").mockRejectedValue(
      new Error("unexpected provider call"),
    );
    using list = spyOn(blip.textToSpeech.deepgram, "listModels");
    blip.close();
    await expect(
      blip.search.search({ query: "example", fresh: true }),
    ).rejects.toThrow("cache is closed");
    await expect(
      blip.textToSpeech.listModels({ ...catalog, fresh: true }),
    ).rejects.toThrow("cache is closed");
    expect(search).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(existsSync(config.database.path)).toBe(false);
  });

  test("opens on first write, reuses cached results and closes once", async () => {
    const config = cacheConfig();
    const blip = createBlip(config);
    using close = spyOn(Database.prototype, "close");
    using list = spyOn(blip.textToSpeech.deepgram, "listModels");
    try {
      expect(existsSync(config.database.path)).toBe(false);
      const result = await blip.textToSpeech.listModels({
        ...catalog,
        fresh: true,
      });
      expect(existsSync(config.database.path)).toBe(true);
      expect(await blip.textToSpeech.listModels(catalog)).toEqual(result);
      expect(list).toHaveBeenCalledTimes(1);
    } finally {
      blip.close();
      blip.close();
    }
    expect(close).toHaveBeenCalledTimes(1);
    await expect(blip.textToSpeech.listModels(catalog)).rejects.toThrow(
      "cache is closed",
    );
  });

  test("closes a connection when cache schema setup fails", async () => {
    const config = cacheConfig();
    using database = openSqliteDatabase(config.database);
    database.run("CREATE TABLE cache_entries (id INTEGER)");
    using close = spyOn(Database.prototype, "close");
    const blip = createBlip(config);
    try {
      await expect(blip.textToSpeech.listModels(catalog)).rejects.toThrow(
        "expires_at_ms",
      );
      expect(close).toHaveBeenCalledTimes(1);

      database.run("DROP TABLE cache_entries");
      expect((await blip.textToSpeech.listModels(catalog)).provider).toBe(
        "deepgram",
      );
    } finally {
      blip.close();
    }
    expect(close).toHaveBeenCalledTimes(2);
  });
});
