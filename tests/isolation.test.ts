import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("isolates environment and rejects unmocked fetch", async () => {
  const home = process.env.HOME ?? "";
  expect(home).toMatch(/blip-tests-/);
  expect(process.env.XDG_CONFIG_HOME).toStartWith(home.replace(/home$/, ""));
  expect(
    Object.keys(process.env).filter((key) => key.startsWith("BLIP_")),
  ).toEqual([]);
  expect(() => fetch("https://example.com")).toThrow(
    "Real network access is disabled",
  );

  const cwd = await mkdtemp(join(tmpdir(), "blip-child-test-"));
  try {
    await writeFile(join(cwd, ".env"), "BLIP_TEST_SENTINEL=secret\n");
    const child = Bun.spawnSync({
      cmd: [
        process.execPath,
        "--no-env-file",
        "-e",
        "process.stdout.write(process.env.BLIP_TEST_SENTINEL ?? 'absent')",
      ],
      cwd,
      env: process.env,
      stdout: "pipe",
    });
    expect(child.exitCode).toBe(0);
    expect(child.stdout.toString()).toBe("absent");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
