export const fetchProviders = ["exa", "tavily"] as const;
export type FetchProvider = (typeof fetchProviders)[number];

export const fetchOutputFormats = ["markdown", "json"] as const;
export type FetchOutputFormat = (typeof fetchOutputFormats)[number];

export type FetchPage = {
  url: string;
  title?: string;
  content: string;
};

export type ProviderFetchRequest = {
  url: string;
  signal?: AbortSignal;
};

export type ProviderCrawlRequest = ProviderFetchRequest & {
  limit: number;
  targets?: string[];
};

export type ProviderMapRequest = ProviderFetchRequest & {
  limit: number;
};

export type FetchRequest = ProviderFetchRequest & {
  provider?: FetchProvider;
  fresh?: boolean;
  maxCharacters?: number;
  outputPath?: string;
  outputFormat?: FetchOutputFormat;
  overwrite?: boolean;
};

export type CrawlRequest = ProviderFetchRequest & {
  provider?: FetchProvider;
  fresh?: boolean;
  limit?: number;
  targets?: string[];
  maxCharacters?: number;
  outputPath?: string;
  outputFormat?: FetchOutputFormat;
  overwrite?: boolean;
};

export type MapRequest = ProviderFetchRequest & {
  provider?: FetchProvider;
  fresh?: boolean;
  limit?: number;
  outputPath?: string;
  outputFormat?: FetchOutputFormat;
  overwrite?: boolean;
};

export type FetchResult = FetchPage & {
  provider: FetchProvider;
};

export type FetchOperationResult = FetchResult & {
  outputPath?: string;
};

export type CrawlResult = {
  provider: FetchProvider;
  root: FetchPage;
  pages: FetchPage[];
};

export type CrawlOperationResult = CrawlResult & {
  outputPath?: string;
};

export type MapResult = {
  provider: FetchProvider;
  rootUrl: string;
  urls: string[];
};

export type MapOperationResult = MapResult & {
  outputPath?: string;
};

export type FetchCapability = {
  readonly config: { apiKey?: string; timeoutMs: number };
  fetch(request: ProviderFetchRequest): Promise<FetchResult>;
  crawl(request: ProviderCrawlRequest): Promise<CrawlResult>;
};

export type MapCapability = {
  map(request: ProviderMapRequest): Promise<MapResult>;
};
