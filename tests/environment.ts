import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export function createTestEnvironment() {
  const root = mkdtempSync(join(tmpdir(), "blip-tests-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  mkdirSync(join(root, "home"));
  for (const command of ["notify", "notify-send"]) {
    writeFileSync(join(bin, command), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  }
  return {
    root,
    env: {
      PATH: [bin, process.env.PATH].filter(Boolean).join(delimiter),
      HOME: join(root, "home"),
      XDG_CONFIG_HOME: join(root, "config"),
      XDG_DATA_HOME: join(root, "data"),
      XDG_CACHE_HOME: join(root, "cache"),
      XDG_STATE_HOME: join(root, "state"),
    },
  };
}
