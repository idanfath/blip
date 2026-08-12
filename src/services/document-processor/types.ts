export const documentCompressionLevels = [
  "light",
  "balanced",
  "strong",
] as const;

export type DocumentCompressionLevel =
  (typeof documentCompressionLevels)[number];

export type DocumentTransformDestination = {
  outputPath?: string;
  overwrite?: boolean;
  replace?: boolean;
};

export type CompressPdfRequest = DocumentTransformDestination & {
  inputPath: string;
  level?: DocumentCompressionLevel;
};

export type MergePdfRequest = {
  inputPaths: readonly string[];
  outputPath: string;
  overwrite?: boolean;
};

export type SplitPdfRequest = {
  inputPath: string;
  outputDir?: string;
  span?: number;
};

export type RotatePdfRequest = DocumentTransformDestination & {
  inputPath: string;
  degrees: number;
  pages?: string;
};

export type CompressPdfResult = {
  provider: "ghostscript";
  operation: "compress";
  inputPath: string;
  outputPath: string;
  level: DocumentCompressionLevel;
  inputSizeBytes: number;
  sizeBytes: number;
  durationMs: number;
};

export type MergePdfResult = {
  provider: "pdfcpu";
  operation: "merge";
  inputPaths: string[];
  outputPath: string;
  sizeBytes: number;
  durationMs: number;
};

export type SplitPdfResult = {
  provider: "pdfcpu";
  operation: "split";
  inputPath: string;
  outputDir: string;
  outputPaths: string[];
  span: number;
  durationMs: number;
};

export type RotatePdfResult = {
  provider: "pdfcpu";
  operation: "rotate";
  inputPath: string;
  outputPath: string;
  degrees: number;
  pages?: string;
  sizeBytes: number;
  durationMs: number;
};

export type DocumentToolDiagnostic = {
  name: "ghostscript" | "pdfcpu";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export interface PdfCompressor {
  compress(request: CompressPdfRequest): Promise<CompressPdfResult>;
}

export interface PdfEditor {
  merge(request: MergePdfRequest): Promise<MergePdfResult>;
  split(request: SplitPdfRequest): Promise<SplitPdfResult>;
  rotate(request: RotatePdfRequest): Promise<RotatePdfResult>;
}
