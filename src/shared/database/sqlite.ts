import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { Database } from "bun:sqlite";

import type { SqliteDatabaseConfig } from "./types.ts";

export const defaultSqliteDatabaseConfig: SqliteDatabaseConfig = {
  path: createDefaultSqliteDatabasePath(),
  busyTimeoutMs: 5_000,
};

export function createDefaultSqliteDatabasePath(
  environment: Record<string, string | undefined> = Bun.env,
): string {
  const configuredHome = environment.XDG_DATA_HOME?.trim();
  const dataHome = configuredHome || join(homedir(), ".local", "share");
  return resolve(dataHome, "blip", "blip.sqlite");
}

export function openSqliteDatabase(
  config: SqliteDatabaseConfig = defaultSqliteDatabaseConfig,
): Database {
  const path = validatePath(config.path);
  const busyTimeoutMs = validateBusyTimeout(config.busyTimeoutMs);

  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }

  const database = new Database(path, {
    create: true,
    readwrite: true,
    safeIntegers: true,
    strict: true,
  });

  try {
    database.run("PRAGMA foreign_keys = ON;");
    database.run(`PRAGMA busy_timeout = ${busyTimeoutMs};`);
    database.run("PRAGMA trusted_schema = OFF;");
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

function validatePath(value: string): string {
  const path = value.trim();

  if (!path) {
    throw new TypeError("database path must not be empty");
  }

  return path === ":memory:" ? path : resolve(path);
}

function validateBusyTimeout(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError("database busy timeout must be a non-negative integer");
  }

  return value;
}
