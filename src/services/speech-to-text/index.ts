export {
  defaultGroqSpeechToTextConfig,
  defaultNineRouterSpeechToTextConfig,
  knownNineRouterDeepgramSpeechToTextModels,
  knownNineRouterGroqSpeechToTextModels,
  normalizeNineRouterBaseUrl,
  readNineRouterSpeechToTextRoute,
  validateNineRouterSpeechToTextModel,
} from "./config.ts";
export type {
  GroqSpeechToTextConfig,
  NineRouterSpeechToTextConfig,
  NineRouterSpeechToTextRoute,
  SpeechToTextConfig,
} from "./config.ts";
export { GroqSpeechToTextProvider } from "./providers/groq.ts";
export { NineRouterSpeechToTextProvider } from "./providers/nine-router.ts";
export {
  selectSpeechToTextProvider,
  SpeechToTextService,
} from "./service.ts";
export {
  groqSpeechToTextModels,
  speechAudioExtensions,
  speechTimestampGranularities,
  speechToTextProviders,
} from "./types.ts";
export type {
  AutomaticSpeechTranscriptionRequest,
  BaseSpeechTranscriptionRequest,
  GroqProviderSpeechTranscriptionRequest,
  GroqSpeechToTextModel,
  GroqSpeechTranscriptionRequest,
  GroqSpeechTranscriptionResult,
  NineRouterProviderSpeechTranscriptionRequest,
  NineRouterSpeechToTextModel,
  NineRouterSpeechTranscriptionRequest,
  NineRouterSpeechTranscriptionResult,
  ProviderSpeechTranscriptionRequest,
  SpeechAudioInput,
  SpeechTimestampGranularity,
  SpeechToTextProvider,
  SpeechTranscriptSegment,
  SpeechTranscriptWord,
  SpeechTranscriptionRequest,
  SpeechTranscriptionResult,
  SpeechTranscriptionResultBase,
} from "./types.ts";
