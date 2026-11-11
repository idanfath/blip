export const parserProviders = [
  "llamaparse",
  "markitdown",
  "paddleocr",
] as const;
export type ParserProvider = (typeof parserProviders)[number];

export type PaddleOcrModel = "PaddleOCR-VL-1.6";

export const llamaParseTiers = [
  "fast",
  "cost_effective",
  "agentic",
  "agentic_plus",
] as const;
export type LlamaParseTier = (typeof llamaParseTiers)[number];

export type BaseParseDocumentRequest = {
  inputPath: string;
  pages?: string;
  extractImages?: boolean;
  signal?: AbortSignal;
};

export type AutomaticParseDocumentRequest = BaseParseDocumentRequest & {
  provider?: undefined;
  tier?: never;
  version?: never;
  prompt?: never;
  useDocOrientationClassify?: never;
  useDocUnwarping?: never;
  useChartRecognition?: never;
};

export type LlamaParseDocumentRequest = BaseParseDocumentRequest & {
  provider: "llamaparse";
  tier?: LlamaParseTier;
  version?: string;
  prompt?: string;
  useDocOrientationClassify?: never;
  useDocUnwarping?: never;
  useChartRecognition?: never;
};

export type MarkItDownDocumentRequest = BaseParseDocumentRequest & {
  provider: "markitdown";
  tier?: never;
  version?: never;
  prompt?: never;
  useDocOrientationClassify?: never;
  useDocUnwarping?: never;
  useChartRecognition?: never;
};

export type PaddleOcrDocumentRequest = BaseParseDocumentRequest & {
  provider: "paddleocr";
  tier?: never;
  version?: never;
  prompt?: never;
  useDocOrientationClassify?: boolean;
  useDocUnwarping?: boolean;
  useChartRecognition?: boolean;
};

export type ParseDocumentRequest =
  | AutomaticParseDocumentRequest
  | LlamaParseDocumentRequest
  | MarkItDownDocumentRequest
  | PaddleOcrDocumentRequest;

export type ProviderParseDocumentRequest = BaseParseDocumentRequest;

export type LlamaParseProviderRequest = ProviderParseDocumentRequest & {
  tier?: LlamaParseTier;
  version?: string;
  prompt?: string;
};

export type MarkItDownProviderRequest = ProviderParseDocumentRequest;

export type PaddleOcrProviderRequest = ProviderParseDocumentRequest & {
  useDocOrientationClassify?: boolean;
  useDocUnwarping?: boolean;
  useChartRecognition?: boolean;
};

export type ParsedImageAsset = {
  index: number;
  filename: string;
  contentType: string;
  sizeBytes: number;
  image: Blob;
};

export type ParsedBoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
  rotation?: number;
  label?: string;
};

export type ParsedItemType =
  | "code"
  | "footer"
  | "header"
  | "heading"
  | "image"
  | "link"
  | "list"
  | "table"
  | "text"
  | "unknown";

export type ParsedTableCell = string | number | null;

export type ParsedItem = {
  type: ParsedItemType;
  sourceType?: string;
  text?: string;
  markdown?: string;
  boundingBoxes?: ParsedBoundingBox[];
  items?: ParsedItem[];
  headingLevel?: number;
  ordered?: boolean;
  url?: string;
  caption?: string;
  rows?: ParsedTableCell[][];
  html?: string;
  csv?: string;
};

export type ParsedPage = {
  pageNumber: number;
  markdown?: string;
  text?: string;
  width?: number;
  height?: number;
  items?: ParsedItem[];
  printedPageNumber?: string;
  confidence?: number;
  originalOrientationDegrees?: number;
  error?: string;
};

export type ParsedDocumentBase = {
  inputPath: string;
  pages: ParsedPage[];
  markdown: string;
  text: string;
  images?: ParsedImageAsset[];
  durationMs: number;
};

export type LlamaParseDocument = ParsedDocumentBase & {
  provider: "llamaparse";
  jobId: string;
  tier: LlamaParseTier;
  version: string;
};

export type MarkItDownDocument = ParsedDocumentBase & {
  provider: "markitdown";
};

export type PaddleOcrDocument = ParsedDocumentBase & {
  provider: "paddleocr";
  jobId: string;
  model: PaddleOcrModel;
};

export type ParsedDocument =
  | LlamaParseDocument
  | MarkItDownDocument
  | PaddleOcrDocument;
