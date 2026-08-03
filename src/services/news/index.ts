export { defaultGNewsConfig } from "./config.ts";
export type { GNewsConfig, NewsConfig } from "./config.ts";
export { GNewsProvider } from "./providers/gnews.ts";
export { NewsService, selectNewsProvider } from "./service.ts";
export {
  newsCategories,
  newsProviders,
  newsSortValues,
} from "./types.ts";
export type {
  NewsArticle,
  NewsCategory,
  NewsHeadlinesOperationResult,
  NewsHeadlinesRequest,
  NewsHeadlinesResult,
  NewsProvider,
  NewsResult,
  NewsSearchOperationResult,
  NewsSearchRequest,
  NewsSearchResult,
  NewsSortBy,
  NewsSource,
  ProviderNewsHeadlinesRequest,
  ProviderNewsRequest,
  ProviderNewsSearchRequest,
} from "./types.ts";
