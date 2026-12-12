import { homedir } from "node:os";
import { runProcess } from "@src/shared/process/run-process.ts";
import { isolatedLaunch } from "./setup.ts";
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

test("runProcess passes the sanitized environment to child processes", async () => {
  const result = await runProcess(process.execPath, [
    "--no-env-file",
    "-e",
    "process.stdout.write(process.env.HOME)",
  ]);
  expect(result.stdout).toBe(process.env.HOME ?? "");
});

test.if(isolatedLaunch)(
  "native lookups and default subprocesses use the isolated home and PATH",
  async () => {
    expect(homedir()).toBe(process.env.HOME ?? "");
    expect(Bun.which("notify-send")).toBe(
      join(homedir(), "..", "bin", "notify-send"),
    );
    const cmd = [
      process.execPath,
      "--no-env-file",
      "-e",
      "process.stdout.write(process.env.HOME)",
    ];
    expect(Bun.spawnSync(cmd).stdout.toString()).toBe(homedir());
    const child = Bun.spawn(cmd);
    expect(await new Response(child.stdout).text()).toBe(homedir());
    expect(await child.exited).toBe(0);
  },
);
