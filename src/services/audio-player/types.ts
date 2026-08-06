export type PlayAudioRequest = {
  audio: Blob;
  fileName: string;
};

export type PlayAudioResult = {
  durationMs: number;
};

export type AudioPlayerDiagnostic = {
  name: "ffplay";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};
