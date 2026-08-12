import {
  parserProviders,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type MarkItDownDocument,
  type MarkItDownProviderRequest,
  type ParseDocumentRequest,
  type ParsedDocument,
  type PaddleOcrDocument,
  type PaddleOcrProviderRequest,
  type ParserProvider,
} from "./types.ts";
import type { MarkItDownDiagnostic } from "./providers/markitdown.ts";

type LlamaParser = {
  parse(request: LlamaParseProviderRequest): Promise<LlamaParseDocument>;
};

type MarkItDownParser = {
  parse(request: MarkItDownProviderRequest): Promise<MarkItDownDocument>;
  diagnose(): Promise<MarkItDownDiagnostic>;
};

type PaddleOcrParser = {
  parse(request: PaddleOcrProviderRequest): Promise<PaddleOcrDocument>;
};

export type ParserAvailability = Record<ParserProvider, boolean>;

export class ParserService {
  constructor(
    readonly llamaparse: LlamaParser,
    readonly markitdown: MarkItDownParser,
    readonly paddleocr: PaddleOcrParser,
    private readonly configured: ParserAvailability,
    readonly defaultProvider?: ParserProvider,
  ) {}

  parse(request: ParseDocumentRequest): Promise<ParsedDocument> {
    const provider = selectParserProvider(
      request.provider,
      this.defaultProvider,
      this.configured,
    );

    if (provider === "llamaparse") {
      return this.llamaparse.parse(toLlamaParseRequest(request));
    }

    if (provider === "markitdown") {
      return this.markitdown.parse(toCommonRequest(request));
    }

    if (provider === "paddleocr") {
      return this.paddleocr.parse(toPaddleOcrRequest(request));
    }

    provider satisfies never;
    throw new Error(`unsupported parser provider: ${provider}`);
  }
}

function toLlamaParseRequest(
  request: ParseDocumentRequest,
): LlamaParseProviderRequest {
  const common = toCommonRequest(request);

  if (request.provider === "llamaparse") {
    return {
      ...common,
      ...(request.tier !== undefined ? { tier: request.tier } : {}),
      ...(request.version !== undefined ? { version: request.version } : {}),
      ...(request.prompt !== undefined ? { prompt: request.prompt } : {}),
    };
  }

  return common;
}

function toPaddleOcrRequest(
  request: ParseDocumentRequest,
): PaddleOcrProviderRequest {
  const common = toCommonRequest(request);

  if (request.provider === "paddleocr" && request.model !== undefined) {
    return { ...common, model: request.model };
  }

  return common;
}

function toCommonRequest(request: ParseDocumentRequest) {
  return {
    inputPath: request.inputPath,
    ...(request.pages !== undefined ? { pages: request.pages } : {}),
    ...(request.extractImages !== undefined
      ? { extractImages: request.extractImages }
      : {}),
    ...(request.signal !== undefined ? { signal: request.signal } : {}),
  };
}

export function selectParserProvider(
  requested: ParserProvider | undefined,
  defaultProvider: ParserProvider | undefined,
  configured: ParserAvailability,
): ParserProvider {
  const selected = requested ?? defaultProvider;

  if (selected) {
    if (!configured[selected]) {
      throw new Error(`parser provider is not configured: ${selected}`);
    }
    return selected;
  }

  const available = parserProviders.filter((provider) => configured[provider]);

  if (available.length === 1) {
    return available[0]!;
  }

  if (available.length === 0) {
    throw new Error("no parser providers are configured");
  }

  throw new Error(
    "multiple parser providers are configured; set BLIP_PARSER_PROVIDER or select one explicitly",
  );
}
