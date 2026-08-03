export type SearchProvider = "serper" | "tavily";

export type ProviderSearchRequest = {
  query: string;
  maxResults?: number;
  signal?: AbortSignal;
};

export type SearchRequest = ProviderSearchRequest & {
  provider?: SearchProvider;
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
