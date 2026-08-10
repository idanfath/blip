import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openSqliteDatabase } from "@src/shared/database/sqlite.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("openSqliteDatabase", () => {
  test("applies connection safety defaults", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 25,
    });

    expect(readPragma(database, "foreign_keys")).toBe(1n);
    expect(readPragma(database, "busy_timeout")).toBe(25n);
    expect(readPragma(database, "trusted_schema")).toBe(0n);

    database.run("CREATE TABLE parent (id INTEGER PRIMARY KEY);");
    database.run(
      "CREATE TABLE child (parent_id INTEGER REFERENCES parent(id));",
    );

    expect(() =>
      database.run("INSERT INTO child (parent_id) VALUES (999);"),
    ).toThrow();
  });

  test("uses strict bindings, safe integers, and transaction rollback", () => {
    using database = openSqliteDatabase({
      path: ":memory:",
      busyTimeoutMs: 0,
    });

    const bindingQuery = database.query<{ value: bigint }, { value: bigint }>(
      "SELECT $value AS value;",
    );
    expect(bindingQuery.get({ value: 9_007_199_254_740_993n })).toEqual({
      value: 9_007_199_254_740_993n,
    });
    expect(() => bindingQuery.get({} as { value: bigint })).toThrow();

    database.run("CREATE TABLE item (value TEXT NOT NULL);");
    const insert = database.query("INSERT INTO item (value) VALUES (?);");
    const fail = database.transaction(() => {
      insert.run("first");
      throw new Error("rollback");
    });

    expect(fail).toThrow("rollback");
    expect(
      database
        .query<{ count: bigint }, []>("SELECT COUNT(*) AS count FROM item;")
        .get(),
    ).toEqual({ count: 0n });
  });

  test("creates parent directories for file databases", async () => {
    const directory = await createTemporaryDirectory();
    const path = join(directory, "nested", "blip.sqlite");

    {
      using database = openSqliteDatabase({ path, busyTimeoutMs: 0 });
      database.run("CREATE TABLE item (value TEXT NOT NULL);");
      database.run("INSERT INTO item (value) VALUES ('saved');");
    }

    using reopened = openSqliteDatabase({ path, busyTimeoutMs: 0 });
    expect(
      reopened.query<{ value: string }, []>("SELECT value FROM item;").get(),
    ).toEqual({ value: "saved" });
  });
});

function readPragma(
  database: ReturnType<typeof openSqliteDatabase>,
  name: string,
): bigint | undefined {
  return database.query(`PRAGMA ${name};`).values()[0]?.[0] as
    | bigint
    | undefined;
}

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "blip-sqlite-"));
  temporaryDirectories.push(directory);
  return directory;
}
