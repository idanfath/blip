export {
  defaultDeepgramTextToSpeechConfig,
  defaultTextToSpeechConfig,
  knownDeepgramAuraTextToSpeechModels,
  knownDeepgramFluxTextToSpeechModels,
  validateDeepgramTextToSpeechModel,
} from "./config.ts";
export type {
  DeepgramTextToSpeechConfig,
  TextToSpeechConfig,
} from "./config.ts";
export { DeepgramTextToSpeechProvider } from "./providers/deepgram.ts";
export {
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
  TextToSpeechFormat,
  TextToSpeechProvider,
  TextToSpeechRequest,
  TextToSpeechResult,
  TextToSpeechResultBase,
} from "./types.ts";
