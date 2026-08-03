export {
  defaultSerperConfig,
  defaultTavilyConfig,
} from "./config.ts";
export type {
  SearchConfig,
  SerperConfig,
  TavilyConfig,
} from "./config.ts";
export { SerperProvider } from "./providers/serper.ts";
export { TavilyProvider } from "./providers/tavily.ts";
export { SearchService, selectSearchProvider } from "./service.ts";
export { searchProviders } from "./types.ts";
export type {
  ProviderSearchRequest,
  SearchOperationResult,
  SearchProvider,
  SearchRequest,
  SearchResult,
  SearchResultItem,
} from "./types.ts";
