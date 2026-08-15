export type RunProcessOptions = {
  cwd?: string;
  env?: Record<string, string | undefined>;
  maxOutputBytes?: number;
  stdio?: "capture" | "inherit";
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type ProcessResult = {
  command: string;
  args: readonly string[];
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
};
