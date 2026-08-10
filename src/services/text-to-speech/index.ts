export {
  deepgramTextToSpeechRoutes,
  defaultDeepgramTextToSpeechConfig,
  defaultNineRouterTextToSpeechConfig,
  defaultTextToSpeechConfig,
  defaultTextToSpeechModelCatalogCacheTtlMs,
  knownDeepgramAuraTextToSpeechModels,
  knownDeepgramFluxTextToSpeechModels,
  knownNineRouterEdgeTextToSpeechModels,
  knownNineRouterGoogleTextToSpeechModels,
  knownNineRouterInworldTextToSpeechModels,
  nineRouterGoogleTextToSpeechLanguages,
  nineRouterTextToSpeechRoutes,
  readNineRouterTextToSpeechRoute,
  validateDeepgramTextToSpeechModel,
  validateNineRouterTextToSpeechModel,
} from "./config.ts";
export type {
  DeepgramTextToSpeechConfig,
  DeepgramTextToSpeechRoute,
  NineRouterTextToSpeechConfig,
  NineRouterTextToSpeechRoute,
  TextToSpeechConfig,
} from "./config.ts";
export { DeepgramTextToSpeechProvider } from "./providers/deepgram.ts";
export { NineRouterTextToSpeechProvider } from "./providers/nine-router.ts";
export {
  selectTextToSpeechProvider,
  TextToSpeechService,
  validateTextToSpeechFormat,
} from "./service.ts";
export {
  textToSpeechFormats,
  textToSpeechProviders,
} from "./types.ts";
export type {
  AutomaticTextToSpeechRequest,
  BaseTextToSpeechRequest,
  DeepgramProviderTextToSpeechRequest,
  DeepgramTextToSpeechModel,
  DeepgramTextToSpeechRequest,
  DeepgramTextToSpeechResult,
  ListTextToSpeechModelsRequest,
  NineRouterProviderTextToSpeechRequest,
  NineRouterTextToSpeechModel,
  NineRouterTextToSpeechRequest,
  NineRouterTextToSpeechResult,
  ProviderTextToSpeechModelListRequest,
  TextToSpeechFormat,
  TextToSpeechModelCatalog,
  TextToSpeechModelCatalogEntry,
  TextToSpeechModelSource,
  TextToSpeechProvider,
  TextToSpeechRouteCatalog,
  TextToSpeechRequest,
  TextToSpeechResult,
  TextToSpeechResultBase,
  TextToSpeechVoiceCatalogEntry,
} from "./types.ts";
