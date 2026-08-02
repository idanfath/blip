import type { ProcessResult, RunProcessOptions } from "./types.ts";

export async function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions = {},
): Promise<ProcessResult> {
  const startedAt = performance.now();
  let timedOut = false;

  const subprocess = Bun.spawn([command, ...args], {
    cwd: options.cwd,
    env: options.env ? { ...Bun.env, ...options.env } : undefined,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });

  const timeout =
    options.timeoutMs && options.timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          subprocess.kill();
        }, options.timeoutMs)
      : undefined;

  try {
    const [exitCode, stdout, stderr] = await Promise.all([
      subprocess.exited,
      subprocess.stdout.text(),
      subprocess.stderr.text(),
    ]);

    return {
      command,
      args,
      exitCode,
      stdout,
      stderr,
      durationMs: Math.round(performance.now() - startedAt),
      timedOut,
    };
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}
