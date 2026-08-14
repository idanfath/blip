export const documentCompressionLevels = [
  "light",
  "balanced",
  "strong",
] as const;

export type DocumentCompressionLevel =
  (typeof documentCompressionLevels)[number];

export const pdfRenderFormats = ["png", "jpeg"] as const;
export type PdfRenderFormat = (typeof pdfRenderFormats)[number];

export const pdfValidationModes = ["relaxed", "strict"] as const;
export type PdfValidationMode = (typeof pdfValidationModes)[number];

export const officeDocumentFormats = ["docx", "pptx", "xlsx"] as const;
export type OfficeDocumentFormat = (typeof officeDocumentFormats)[number];

export type DocumentTransformDestination = {
  outputPath?: string;
  overwrite?: boolean;
  replace?: boolean;
};

export type CompressPdfRequest = DocumentTransformDestination & {
  inputPath: string;
  level?: DocumentCompressionLevel;
};

export type ConvertOfficeDocumentRequest = {
  inputPath: string;
  outputPath?: string;
  overwrite?: boolean;
};

export type RenderPdfRequest = {
  inputPath: string;
  outputDir?: string;
  format?: PdfRenderFormat;
  dpi?: number;
  quality?: number;
  pages?: string;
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

export type InspectPdfRequest = {
  inputPath: string;
};

export type ValidatePdfRequest = {
  inputPath: string;
  mode?: PdfValidationMode;
};

export type SetPdfMetadataRequest = DocumentTransformDestination & {
  inputPath: string;
  title?: string;
  author?: string;
  subject?: string;
  keywords?: readonly string[];
  properties?: Readonly<Record<string, string>>;
};

export type RemovePdfMetadataRequest = DocumentTransformDestination & {
  inputPath: string;
  title?: boolean;
  author?: boolean;
  subject?: boolean;
  keywords?: boolean;
  properties?: readonly string[];
  all?: boolean;
};

export type ExtractPdfRequest = Omit<
  DocumentTransformDestination,
  "replace"
> & {
  inputPath: string;
  pages: string;
};

export type RemovePdfPagesRequest = DocumentTransformDestination & {
  inputPath: string;
  pages: string;
};

export type ReorderPdfPagesRequest = DocumentTransformDestination & {
  inputPath: string;
  pages: string;
};

export type CreatePdfRequest = {
  inputPaths: readonly string[];
  outputPath: string;
  overwrite?: boolean;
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

export type ConvertOfficeDocumentResult = {
  provider: "libreoffice";
  operation: "convert";
  inputPath: string;
  inputFormat: OfficeDocumentFormat;
  outputPath: string;
  format: "pdf";
  sizeBytes: number;
  durationMs: number;
};

export type RenderPdfResult = {
  provider: "ghostscript";
  operation: "render";
  inputPath: string;
  outputDir: string;
  outputPaths: string[];
  format: PdfRenderFormat;
  dpi: number;
  quality?: number;
  pages?: string;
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

export type PdfPageSize = {
  width: number;
  height: number;
};

export type InspectPdfResult = {
  provider: "pdfcpu";
  inputPath: string;
  version: string;
  pageCount: number;
  pageSizes: PdfPageSize[];
  title?: string;
  author?: string;
  subject?: string;
  producer?: string;
  creator?: string;
  creationDate?: string;
  modificationDate?: string;
  encrypted: boolean;
  linearized: boolean;
  bookmarks: boolean;
  form: boolean;
  signatures: boolean;
  keywords: string[];
  properties: Record<string, string>;
  sizeBytes: number;
  durationMs: number;
};

export type ValidatePdfResult = {
  provider: "pdfcpu";
  operation: "validate";
  inputPath: string;
  mode: PdfValidationMode;
  valid: true;
  durationMs: number;
};

export type PdfMetadataTransformResult = {
  provider: "pdfcpu";
  operation: "metadata-set" | "metadata-remove";
  inputPath: string;
  outputPath: string;
  sizeBytes: number;
  durationMs: number;
};

export type PdfPageTransformResult = {
  provider: "pdfcpu";
  operation: "extract" | "remove" | "reorder";
  inputPath: string;
  outputPath: string;
  pages: string;
  sizeBytes: number;
  durationMs: number;
};

export type CreatePdfResult = {
  provider: "pdfcpu";
  operation: "create";
  inputPaths: string[];
  outputPath: string;
  sizeBytes: number;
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
  name: "ghostscript" | "libreoffice" | "pdfcpu";
  ok: boolean;
  configuredBinary: string;
  resolvedPath?: string;
  version?: string;
  error?: string;
};

export interface PdfCompressor {
  compress(request: CompressPdfRequest): Promise<CompressPdfResult>;
  render(request: RenderPdfRequest): Promise<RenderPdfResult>;
}

export interface PdfEditor {
  inspect(request: InspectPdfRequest): Promise<InspectPdfResult>;
  validate(request: ValidatePdfRequest): Promise<ValidatePdfResult>;
  setMetadata(
    request: SetPdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult>;
  removeMetadata(
    request: RemovePdfMetadataRequest,
  ): Promise<PdfMetadataTransformResult>;
  extract(request: ExtractPdfRequest): Promise<PdfPageTransformResult>;
  remove(request: RemovePdfPagesRequest): Promise<PdfPageTransformResult>;
  reorder(request: ReorderPdfPagesRequest): Promise<PdfPageTransformResult>;
  create(request: CreatePdfRequest): Promise<CreatePdfResult>;
  merge(request: MergePdfRequest): Promise<MergePdfResult>;
  split(request: SplitPdfRequest): Promise<SplitPdfResult>;
  rotate(request: RotatePdfRequest): Promise<RotatePdfResult>;
}
