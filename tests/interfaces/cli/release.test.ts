import { expect, test } from "bun:test";
import { version } from "../../../package.json";
import { runUpdate } from "@src/interfaces/cli/commands/release.ts";
import { CliUsageError } from "@src/interfaces/cli/errors.ts";

test("version aliases work without application configuration", () => {
  for (const flag of ["version", "--version", "-V"]) {
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "--no-env-file",
        "src/interfaces/cli/index.ts",
        flag,
      ],
      env: { ...Bun.env, BLIP_ENV_FILE: "/missing/blip/env" },
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toBe(`blip ${version}\n`);
  }
});

test("update rejects unknown flags and source execution before downloading", async () => {
  await expect(runUpdate(["--force"])).rejects.toBeInstanceOf(CliUsageError);
  await expect(runUpdate([])).rejects.toThrow("managed ~/.local/bin/blip");
});
