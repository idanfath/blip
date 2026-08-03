export {
  defaultCurrentsConfig,
  defaultGNewsConfig,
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
