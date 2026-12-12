import { rmSync } from "node:fs";
import { createTestEnvironment } from "../tests/environment.ts";

const { root, env } = createTestEnvironment();
try {
  const result = Bun.spawnSync({
    cmd: [process.execPath, "--no-env-file", "test", ...Bun.argv.slice(2)],
    env: { ...env, BLIP_TEST_ROOT: root },
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  process.exitCode = result.exitCode ?? 1;
} finally {
  rmSync(root, { recursive: true, force: true });
}
