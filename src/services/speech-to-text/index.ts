export { defaultGroqSpeechToTextConfig } from "./config.ts";
export type {
  GroqSpeechToTextConfig,
  SpeechToTextConfig,
} from "./config.ts";
export { GroqSpeechToTextProvider } from "./providers/groq.ts";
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
