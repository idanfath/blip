import { describe, expect, test } from "bun:test";

import type {
  PlayAudioRequest,
  PlayAudioResult,
} from "@src/services/audio-player/index.ts";
import type {
  TextToSpeechRequest,
  TextToSpeechResult,
} from "@src/services/text-to-speech/index.ts";
import { SpeakAndPlayWorkflow } from "@src/workflows/speak-and-play.ts";

describe("SpeakAndPlayWorkflow", () => {
  test("synthesizes once and plays the returned Blob", async () => {
    const audio = new Blob([new Uint8Array([1])], { type: "audio/mpeg" });
    let synthesisRequest: TextToSpeechRequest | undefined;
    let playbackRequest: PlayAudioRequest | undefined;
    const speech: TextToSpeechResult = {
      provider: "deepgram",
      model: "aura-2-thalia-en",
      format: "mp3",
      contentType: "audio/mpeg",
      audio,
      outputPath: "/tmp/speech.mp3",
      durationMs: 10,
    };
    const workflow = new SpeakAndPlayWorkflow(
      {
        async synthesize(request) {
          synthesisRequest = request;
          return speech;
        },
      },
      {
        async play(request): Promise<PlayAudioResult> {
          playbackRequest = request;
          return { durationMs: 20 };
        },
      },
    );

    const request: TextToSpeechRequest = {
      text: "hello",
      outputPath: "speech.mp3",
    };
    const result = await workflow.run(request);

    expect(synthesisRequest).toBe(request);
    expect(playbackRequest).toEqual({
      audio,
      fileName: "speech.mp3",
    });
    expect(result).toEqual({
      speech,
      playbackDurationMs: 20,
    });
  });
});
