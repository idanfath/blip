import type { AudioPlayerService } from "@src/services/audio-player/index.ts";
import type {
  TextToSpeechRequest,
  TextToSpeechResult,
  TextToSpeechService,
} from "@src/services/text-to-speech/index.ts";

export type SpeakAndPlayResult = {
  speech: TextToSpeechResult;
  playbackDurationMs: number;
};

type TextToSpeechCapability = Pick<TextToSpeechService, "synthesize">;
type AudioPlayerCapability = Pick<AudioPlayerService, "play">;

export class SpeakAndPlayWorkflow {
  constructor(
    private readonly textToSpeech: TextToSpeechCapability,
    private readonly audioPlayer: AudioPlayerCapability,
  ) {}

  async run(request: TextToSpeechRequest): Promise<SpeakAndPlayResult> {
    const speech = await this.textToSpeech.synthesize(request);
    const playback = await this.audioPlayer.play({
      audio: speech.audio,
      fileName: `speech.${speech.format}`,
    });

    return {
      speech,
      playbackDurationMs: playback.durationMs,
    };
  }
}
