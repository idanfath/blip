export const parserProviders = ["llamaparse"] as const;
export type ParserProvider = (typeof parserProviders)[number];

export const llamaParseTiers = [
  "fast",
  "cost_effective",
  "agentic",
  "agentic_plus",
] as const;
export type LlamaParseTier = (typeof llamaParseTiers)[number];

export type ParseDocumentRequest = {
  inputPath: string;
  provider?: ParserProvider;
  pages?: string;
  tier?: LlamaParseTier;
  version?: string;
  prompt?: string;
  extractImages?: boolean;
  signal?: AbortSignal;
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

export type ParsedDocument = {
  provider: ParserProvider;
  inputPath: string;
  jobId: string;
  tier: LlamaParseTier;
  version: string;
  pages: ParsedPage[];
  markdown: string;
  text: string;
  images?: ParsedImageAsset[];
  durationMs: number;
};

export interface DocumentParser {
  readonly config: { apiKey?: string };
  parse(request: ParseDocumentRequest): Promise<ParsedDocument>;
}
