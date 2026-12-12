import type { ReadableStreamDefaultReader } from "node:stream/web";
import type { ProcessResult, RunProcessOptions } from "./types.ts";

const defaultMaxOutputBytes = 16 * 1024 * 1024;
const killGraceMs = 1000;

export async function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions = {},
): Promise<ProcessResult> {
  options.signal?.throwIfAborted();
  const startedAt = performance.now();
  const inheritStdio = options.stdio === "inherit";
  const useProcessGroup = !inheritStdio && process.platform !== "win32";
  const maxOutputBytes =
    inheritStdio || options.maxOutputBytes === undefined
      ? defaultMaxOutputBytes
      : validateMaxOutputBytes(options.maxOutputBytes);
  const outputBudget = { remaining: maxOutputBytes };
  let outputLimitExceeded = false;
  let timedOut = false;
  let aborted = false;
  let terminating = false;
  let forceKill: ReturnType<typeof setTimeout> | undefined;

  const subprocess = Bun.spawn([command, ...args], {
    detached: useProcessGroup,
    cwd: options.cwd,
    env: options.env ? { ...Bun.env, ...options.env } : undefined,
    stdin: inheritStdio ? "inherit" : "ignore",
    stdout: inheritStdio ? "inherit" : "pipe",
    stderr: inheritStdio ? "inherit" : "pipe",
  });

  const stdoutReader = subprocess.stdout?.getReader();
  const stderrReader = subprocess.stderr?.getReader();

  const sendSignal = (signal: "SIGTERM" | "SIGKILL"): void => {
    if (useProcessGroup) {
      try {
        process.kill(-subprocess.pid, signal);
        return;
      } catch {
        // the process group may have already exited
      }
    }
    if (subprocess.exitCode === null) subprocess.kill(signal);
  };

  const terminate = (): void => {
    if (terminating) {
      return;
    }

    terminating = true;
    sendSignal("SIGTERM");
    forceKill = setTimeout(() => {
      sendSignal("SIGKILL");
      // descendants outside the group may still hold either pipe open
      void stdoutReader?.cancel().catch(() => {});
      void stderrReader?.cancel().catch(() => {});
    }, killGraceMs);
  };

  const abort = (): void => {
    aborted = true;
    terminate();
  };

  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) {
    abort();
  }

  const timeout =
    options.timeoutMs && options.timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          terminate();
        }, options.timeoutMs)
      : undefined;

  const onLimitExceeded = () => {
    outputLimitExceeded = true;
    terminate();
  };

  try {
    const [exitCode, stdout, stderr] = await Promise.all([
      subprocess.exited,
      readOutput(stdoutReader, outputBudget, onLimitExceeded),
      readOutput(stderrReader, outputBudget, onLimitExceeded),
    ]);

    if (outputLimitExceeded) {
      throw new Error(`process output exceeded ${maxOutputBytes} bytes`);
    }

    if (aborted) {
      throw options.signal?.reason ?? new DOMException("Aborted", "AbortError");
    }

    return {
      command,
      args,
      exitCode,
      stdout,
      stderr,
      durationMs: Math.round(performance.now() - startedAt),
      timedOut,
    };
  } catch (error) {
    terminate();
    await subprocess.exited;
    throw error;
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }

    if (forceKill) {
      clearTimeout(forceKill);
    }

    options.signal?.removeEventListener("abort", abort);
  }
}

async function readOutput(
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined,
  budget: { remaining: number },
  onLimitExceeded: () => void,
): Promise<string> {
  if (!reader) return "";
  const decoder = new TextDecoder();
  const chunks: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      const capturedLength = Math.min(value.byteLength, budget.remaining);

      if (capturedLength > 0) {
        chunks.push(
          decoder.decode(value.subarray(0, capturedLength), { stream: true }),
        );
        budget.remaining -= capturedLength;
      }

      if (capturedLength < value.byteLength) {
        onLimitExceeded();
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  chunks.push(decoder.decode());
  return chunks.join("");
}

function validateMaxOutputBytes(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError("max output bytes must be a positive integer");
  }

  return value;
}
