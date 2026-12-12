export const searchProviders = ["serper", "tavily", "exa"] as const;
export type SearchProvider = (typeof searchProviders)[number];

export const exaSearchTypes = ["instant", "fast", "auto"] as const;
export type ExaSearchType = (typeof exaSearchTypes)[number];

export const exaSearchCategories = [
  "company",
  "people",
  "research-paper",
  "news",
  "personal-site",
  "financial-report",
] as const;
export type ExaSearchCategory = (typeof exaSearchCategories)[number];

export type ProviderSearchRequest = {
  query: string;
  maxResults?: number;
  signal?: AbortSignal;
};

export type ExaSearchRequest = ProviderSearchRequest & {
  searchType?: ExaSearchType;
  category?: ExaSearchCategory;
  country?: string;
};

export type SearchRequest = ProviderSearchRequest & {
  provider?: SearchProvider;
  fresh?: boolean;
  searchType?: ExaSearchType;
  category?: ExaSearchCategory;
  country?: string;
  outputPath?: string;
  overwrite?: boolean;
};

export type SearchResultItem = {
  title: string;
  url: string;
  snippet?: string;
  position: number;
  score?: number;
  publishedText?: string;
};

export type SearchResult = {
  provider: SearchProvider;
  query: string;
  results: SearchResultItem[];
};

export type SearchOperationResult = SearchResult & {
  outputPath?: string;
};

export type SearchCapability<Request = ProviderSearchRequest> = {
  readonly config: { apiKey?: string; timeoutMs: number };
  search(request: Request): Promise<SearchResult>;
};
