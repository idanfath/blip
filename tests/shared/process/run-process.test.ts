import { describe, expect, test } from "bun:test";

import { runProcess } from "@src/shared/process/run-process.ts";

describe("runProcess", () => {
  test("captures stdout and stderr from a successful process", async () => {
    const args = [
      "-e",
      'process.stdout.write("output"); process.stderr.write("warning")',
    ];

    const result = await runProcess(process.execPath, args);

    expect(result).toMatchObject({
      command: process.execPath,
      args,
      exitCode: 0,
      stdout: "output",
      stderr: "warning",
      timedOut: false,
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  test("returns a nonzero exit code", async () => {
    const result = await runProcess(process.execPath, [
      "-e",
      "process.exit(7)",
    ]);

    expect(result.exitCode).toBe(7);
    expect(result.timedOut).toBe(false);
  });

  test("supports inherited terminal streams", async () => {
    const result = await runProcess(
      process.execPath,
      ["-e", "process.exit(0)"],
      { stdio: "inherit" },
    );

    expect(result).toMatchObject({
      exitCode: 0,
      stdout: "",
      stderr: "",
      timedOut: false,
    });
  });

  test("terminates and marks a timed-out process", async () => {
    const result = await runProcess(
      process.execPath,
      ["-e", "await Bun.sleep(10_000)"],
      { timeoutMs: 20 },
    );

    expect(result.timedOut).toBe(true);
    expect(result.exitCode).not.toBe(0);
  });

  test("force-kills a timed-out process that ignores termination", async () => {
    const result = await runProcess(
      process.execPath,
      ["-e", 'process.on("SIGTERM", () => {}); setInterval(() => {}, 10_000)'],
      { timeoutMs: 100 },
    );

    expect(result.timedOut).toBe(true);
    expect(result.exitCode).not.toBe(0);
    expect(result.durationMs).toBeGreaterThanOrEqual(1000);
    expect(result.durationMs).toBeLessThan(3000);
  });

  test.skipIf(process.platform === "win32")(
    "times out descendants holding pipes after the parent exits",
    async () => {
      const result = await runProcess(
        "sh",
        ["-c", "echo started; sleep 4 & exit 0"],
        {
          timeoutMs: 150,
        },
      );

      expect(result.timedOut).toBe(true);
      expect(result.stdout).toBe("started\n");
      expect(result.durationMs).toBeLessThan(2500);
    },
  );

  test.skipIf(process.platform === "win32")(
    "cancels a running process and its descendants",
    async () => {
      const controller = new AbortController();
      const running = runProcess("sh", ["-c", "sleep 4 & wait"], {
        signal: controller.signal,
      });
      const started = performance.now();
      setTimeout(() => controller.abort(new Error("cancelled")), 100);

      await expect(running).rejects.toThrow("cancelled");
      expect(performance.now() - started).toBeLessThan(2500);
    },
  );

  test("rejects output beyond the configured capture limit", async () => {
    const processPromise = runProcess(
      process.execPath,
      ["-e", 'process.stdout.write("x".repeat(1_000_000))'],
      { maxOutputBytes: 1024 },
    );

    await expect(processPromise).rejects.toThrow(
      "process output exceeded 1024 bytes",
    );
  });

  test("does not spawn when already cancelled", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      runProcess(process.execPath, ["-e", "process.exit(0)"], {
        signal: controller.signal,
      }),
    ).rejects.toThrow("aborted");
  });
});
