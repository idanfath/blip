export {
  defaultCurrentsConfig,
  defaultGNewsConfig,
  defaultNewsCacheTtlMs,
  defaultNewsDataConfig,
} from "./config.ts";
export type {
  CurrentsConfig,
  GNewsConfig,
  NewsConfig,
  NewsDataConfig,
} from "./config.ts";
export { CurrentsProvider } from "./providers/currents.ts";
export { GNewsProvider } from "./providers/gnews.ts";
export { NewsDataProvider } from "./providers/newsdata.ts";
export { NewsService, selectNewsProvider } from "./service.ts";
export {
  newsCategories,
  newsProviders,
  newsSearchFields,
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
  NewsSearchField,
  NewsSortBy,
  NewsSource,
  ProviderNewsHeadlinesRequest,
  ProviderNewsRequest,
  ProviderNewsSearchRequest,
} from "./types.ts";
