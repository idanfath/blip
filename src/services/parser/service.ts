import type { LlamaParseProvider } from "./providers/llamaparse.ts";
import {
  parserProviders,
  type ParseDocumentRequest,
  type ParsedDocument,
  type ParserProvider,
} from "./types.ts";

export class ParserService {
  constructor(
    readonly llamaparse: Pick<LlamaParseProvider, "config" | "parse">,
    readonly defaultProvider?: ParserProvider,
  ) {}

  parse(request: ParseDocumentRequest): Promise<ParsedDocument> {
    const provider = selectParserProvider(
      request.provider,
      this.defaultProvider,
      Boolean(this.llamaparse.config.apiKey),
    );

    return this[provider].parse({ ...request, provider });
  }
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
