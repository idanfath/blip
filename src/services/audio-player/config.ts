export type AudioPlayerConfig = {
  binary: string;
  timeoutMs: number;
};

export const defaultAudioPlayerConfig: AudioPlayerConfig = {
  binary: "ffplay",
  timeoutMs: 600_000,
};
