import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const path = process.env.PATH ?? "";
const root = mkdtempSync(join(tmpdir(), "blip-tests-"));
const bin = join(root, "bin");
mkdirSync(bin);
for (const command of ["notify", "notify-send"]) {
  writeFileSync(join(bin, command), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
}

for (const key of Object.keys(process.env)) delete process.env[key];
Object.assign(process.env, {
  PATH: `${bin}:${path}`,
  HOME: join(root, "home"),
  XDG_CONFIG_HOME: join(root, "config"),
  XDG_DATA_HOME: join(root, "data"),
  XDG_CACHE_HOME: join(root, "cache"),
  XDG_STATE_HOME: join(root, "state"),
});

globalThis.fetch = (() => {
  throw new Error("Real network access is disabled in tests");
}) as unknown as typeof fetch;

process.on("exit", () => rmSync(root, { recursive: true, force: true }));
