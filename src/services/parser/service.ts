import {
  parserProviders,
  type LlamaParseDocument,
  type LlamaParseProviderRequest,
  type ParseDocumentRequest,
  type ParsedDocument,
  type ParserProvider,
} from "./types.ts";

type LlamaParser = {
  parse(request: LlamaParseProviderRequest): Promise<LlamaParseDocument>;
};

export class ParserService {
  constructor(
    readonly llamaparse: LlamaParser,
    private readonly llamaParseConfigured: boolean,
    readonly defaultProvider?: ParserProvider,
  ) {}

  parse(request: ParseDocumentRequest): Promise<ParsedDocument> {
    const provider = selectParserProvider(
      request.provider,
      this.defaultProvider,
      this.llamaParseConfigured,
    );

    if (provider === "llamaparse") {
      return this.llamaparse.parse(toLlamaParseRequest(request));
    }

    provider satisfies never;
    throw new Error(`unsupported parser provider: ${provider}`);
  }
}

function toLlamaParseRequest(
  request: ParseDocumentRequest,
): LlamaParseProviderRequest {
  const common = {
    inputPath: request.inputPath,
    ...(request.pages !== undefined ? { pages: request.pages } : {}),
    ...(request.extractImages !== undefined
      ? { extractImages: request.extractImages }
      : {}),
    ...(request.signal !== undefined ? { signal: request.signal } : {}),
  };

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

export function selectParserProvider(
  requested: ParserProvider | undefined,
  defaultProvider: ParserProvider | undefined,
  llamaParseConfigured: boolean,
): ParserProvider {
  const configured = {
    llamaparse: llamaParseConfigured,
  } satisfies Record<ParserProvider, boolean>;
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
