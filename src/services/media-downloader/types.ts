export type DownloadRequest = {
  url: string;
  outputDir?: string;
  fileName?: string;
};

export type DownloadResult = {
  provider: "aria2c";
  outputDir: string;
  outputPath?: string;
  durationMs: number;
};

export type Aria2cDiagnostic = {
  name: "aria2c";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};
