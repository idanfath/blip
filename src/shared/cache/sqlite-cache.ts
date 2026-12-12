import type { Database } from "bun:sqlite";

type Clock = () => number;

type CacheRow = {
  valueJson: string;
  expiresAtMs: number | bigint;
};

type CacheKeyBindings = {
  namespace: string;
  key: string;
};

type CacheRowBindings = CacheKeyBindings & CacheRow;

type CacheWriteBindings = CacheKeyBindings & {
  valueJson: string;
  expiresAtMs: number;
};

const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS cache_entries (
    namespace TEXT NOT NULL CHECK (length(trim(namespace)) > 0),
    key TEXT NOT NULL CHECK (length(trim(key)) > 0),
    value_json TEXT NOT NULL,
    expires_at_ms INTEGER NOT NULL CHECK (expires_at_ms >= 0),
    PRIMARY KEY (namespace, key)
  ) STRICT;
`;

const PRUNE_SQL = `
  DELETE FROM cache_entries WHERE rowid IN (
    SELECT rowid FROM cache_entries
    WHERE expires_at_ms <= $now ORDER BY expires_at_ms LIMIT 128
  );
`;

const READ_SQL = `
  SELECT
    value_json AS valueJson,
    expires_at_ms AS expiresAtMs
  FROM cache_entries
  WHERE namespace = $namespace AND key = $key;
`;

const WRITE_SQL = `
  INSERT INTO cache_entries (namespace, key, value_json, expires_at_ms)
  VALUES ($namespace, $key, $valueJson, $expiresAtMs)
  ON CONFLICT (namespace, key) DO UPDATE SET
    value_json = excluded.value_json,
    expires_at_ms = excluded.expires_at_ms;
`;

const DELETE_SQL = `
  DELETE FROM cache_entries
  WHERE namespace = $namespace AND key = $key;
`;

const DELETE_ROW_SQL = `
  DELETE FROM cache_entries
  WHERE namespace = $namespace
    AND key = $key
    AND value_json = $valueJson
    AND expires_at_ms = $expiresAtMs;
`;

export class SqliteCache {
  constructor(
    private readonly database: Database,
    private readonly clock: Clock = Date.now,
  ) {
    this.database.run(CREATE_TABLE_SQL);
    this.database.run(
      "CREATE INDEX IF NOT EXISTS cache_expiration ON cache_entries(expires_at_ms)",
    );
  }

  get<T>(namespace: string, key: string): T | undefined {
    const validated = validateKey(namespace, key);
    const row = this.database
      .query<CacheRow, CacheKeyBindings>(READ_SQL)
      .get(validated);

    if (!row) {
      return undefined;
    }

    if (isExpired(row.expiresAtMs, readNow(this.clock))) {
      this.deleteRow(validated, row);
      return undefined;
    }

    try {
      return JSON.parse(row.valueJson) as T;
    } catch {
      this.deleteRow(validated, row);
      return undefined;
    }
  }

  set(namespace: string, key: string, value: unknown, ttlMs: number): void {
    const validated = validateKey(namespace, key);
    const now = readNow(this.clock);
    const expiresAtMs = createExpiration(now, ttlMs);
    const valueJson = serialize(value);

    this.database.query<never, { now: number }>(PRUNE_SQL).run({ now });
    this.database
      .query<never, CacheWriteBindings>(WRITE_SQL)
      .run({ ...validated, valueJson, expiresAtMs });
  }

  delete(namespace: string, key: string): void {
    this.database
      .query<never, CacheKeyBindings>(DELETE_SQL)
      .run(validateKey(namespace, key));
  }

  private deleteRow(key: CacheKeyBindings, row: CacheRow): void {
    this.database
      .query<never, CacheRowBindings>(DELETE_ROW_SQL)
      .run({ ...key, ...row });
  }
}

function validateKey(namespace: string, key: string): CacheKeyBindings {
  if (!namespace.trim()) {
    throw new TypeError("cache namespace must not be empty");
  }

  if (!key.trim()) {
    throw new TypeError("cache key must not be empty");
  }

  return { namespace, key };
}

function readNow(clock: Clock): number {
  const now = clock();

  if (!Number.isSafeInteger(now) || now < 0) {
    throw new TypeError("cache clock must return a non-negative safe integer");
  }

  return now;
}

function createExpiration(now: number, ttlMs: number): number {
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new TypeError("cache TTL must be a positive safe integer");
  }

  const expiresAtMs = now + ttlMs;

  if (!Number.isSafeInteger(expiresAtMs)) {
    throw new RangeError("cache expiration exceeds the safe integer range");
  }

  return expiresAtMs;
}

function isExpired(expiresAtMs: number | bigint, now: number): boolean {
  return typeof expiresAtMs === "bigint"
    ? expiresAtMs <= BigInt(now)
    : expiresAtMs <= now;
}

function serialize(value: unknown): string {
  try {
    const valueJson = JSON.stringify(value);

    if (valueJson === undefined) {
      throw new TypeError();
    }

    return valueJson;
  } catch (error) {
    throw new TypeError("cache value must be JSON-serializable", {
      cause: error,
    });
  }
}

export type ResultCache = Pick<SqliteCache, "get" | "set"> & {
  assertOpen?(): void;
};

export function createLazySqliteCache(
  open: () => Database,
): ResultCache & { close(): void } {
  let active: { database: Database; cache: SqliteCache } | undefined;
  let closed = false;

  function assertOpen() {
    if (closed) throw new Error("cache is closed");
  }

  function cache(): SqliteCache {
    assertOpen();
    if (active) return active.cache;

    const database = open();
    try {
      active = { database, cache: new SqliteCache(database) };
      return active.cache;
    } catch (error) {
      database.close();
      throw error;
    }
  }

  return {
    assertOpen,
    get: (namespace, key) => cache().get(namespace, key),
    set: (namespace, key, value, ttlMs) =>
      cache().set(namespace, key, value, ttlMs),
    close() {
      active?.database.close();
      active = undefined;
      closed = true;
    },
  };
}

export async function readThroughCache<T>(
  cache: ResultCache | undefined,
  ttlMs: number,
  namespace: string,
  key: string,
  fresh: boolean | undefined,
  load: () => Promise<T>,
): Promise<T> {
  if (fresh) cache?.assertOpen?.();
  if (!fresh) {
    const cached = cache?.get<T>(namespace, key);
    if (cached !== undefined) return cached;
  }
  const result = await load();
  cache?.set(namespace, key, result, ttlMs);
  return result;
}
