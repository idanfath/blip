export type GenerateQrRequest = {
  content: string;
  outputPath?: string;
  overwrite?: boolean;
};

export type GenerateQrResult =
  | {
      output: "terminal";
      text: string;
    }
  | {
      output: "file";
      outputPath: string;
    };
