export type RunProcessOptions = {
  cwd?: string;
  env?: Record<string, string | undefined>;
  maxOutputBytes?: number;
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
