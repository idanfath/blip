export type Aria2cConfig = {
  binary: string;
  downloadDir: string;
  timeoutMs: number;
};

export const defaultAria2cConfig: Aria2cConfig = {
  binary: "aria2c",
  downloadDir: "storage/downloads",
  timeoutMs: 30 * 60 * 1000,
};
