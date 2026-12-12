export const newsProviders = ["gnews", "currents", "newsdata"] as const;
export type NewsProvider = (typeof newsProviders)[number];

export const newsSortValues = ["publishedAt", "relevance"] as const;
export type NewsSortBy = (typeof newsSortValues)[number];

export const newsSearchFields = ["title", "description", "content"] as const;
export type NewsSearchField = (typeof newsSearchFields)[number];

export const newsCategories = [
  "general",
  "world",
  "nation",
  "business",
  "technology",
  "entertainment",
  "sports",
  "science",
  "health",
] as const;
export type NewsCategory = (typeof newsCategories)[number];

export type ProviderNewsRequest = {
  maxResults?: number;
  language?: string;
  country?: string;
  signal?: AbortSignal;
};

export type ProviderNewsSearchRequest = ProviderNewsRequest & {
  query: string;
  from?: string;
  to?: string;
  searchFields?: readonly NewsSearchField[];
  sortBy?: NewsSortBy;
};

export type ProviderNewsHeadlinesRequest = ProviderNewsRequest & {
  category?: NewsCategory;
  query?: string;
};

export type NewsOutputRequest = {
  provider?: NewsProvider;
  fresh?: boolean;
  outputPath?: string;
  overwrite?: boolean;
};

export type NewsSearchRequest = ProviderNewsSearchRequest & NewsOutputRequest;

export type NewsHeadlinesRequest = ProviderNewsHeadlinesRequest &
  NewsOutputRequest;

export type NewsSource = {
  id?: string;
  name: string;
  url?: string;
  countryCode?: string;
};

export type NewsArticle = {
  providerArticleId?: string;
  title: string;
  url: string;
  description?: string;
  imageUrl?: string;
  publishedAt?: string;
  language?: string;
  authors?: string[];
  categories?: string[];
  source: NewsSource;
  position: number;
};

export type NewsSearchResult = {
  operation: "search";
  provider: NewsProvider;
  query: string;
  totalCount?: number;
  articles: NewsArticle[];
};

export type NewsHeadlinesResult = {
  operation: "headlines";
  provider: NewsProvider;
  category: NewsCategory;
  query?: string;
  totalCount?: number;
  articles: NewsArticle[];
};

export type NewsResult = NewsSearchResult | NewsHeadlinesResult;

export type NewsSearchOperationResult = NewsSearchResult & {
  outputPath?: string;
};

export type NewsHeadlinesOperationResult = NewsHeadlinesResult & {
  outputPath?: string;
};

export type NewsCapability = {
  readonly config: { readonly apiKey?: string };
  search(request: ProviderNewsSearchRequest): Promise<NewsSearchResult>;
  headlines(
    request: ProviderNewsHeadlinesRequest,
  ): Promise<NewsHeadlinesResult>;
};
