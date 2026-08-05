import { describe, expect, test } from "bun:test";

import { validateProviderSpeechTranscriptionRequest } from "@src/services/speech-to-text/validation.ts";

describe("speech-to-text validation", () => {
  test("normalizes audio metadata, language, and timestamp values", () => {
    const result = validateProviderSpeechTranscriptionRequest({
      audio: {
        content: new Blob(["audio"], { type: "audio/wav" }),
        fileName: " recording.WAV ",
      },
      language: " id ",
      timestamps: ["word", "segment", "word"],
    });

    expect(result.audio.fileName).toBe("recording.WAV");
    expect(result.language).toBe("id");
    expect(result.timestamps).toEqual(["word", "segment"]);
  });

  test("rejects empty, path-shaped, and non-audio input", () => {
    expect(() =>
      validateProviderSpeechTranscriptionRequest({
        audio: { content: new Blob([]), fileName: "empty.wav" },
      }),
    ).toThrow("speech transcription audio must not be empty");
    expect(() =>
      validateProviderSpeechTranscriptionRequest({
        audio: { content: new Blob(["x"]), fileName: "private/audio.wav" },
      }),
    ).toThrow("filename must not contain a path");
    expect(() =>
      validateProviderSpeechTranscriptionRequest({
        audio: {
          content: new Blob(["x"], { type: "video/mp4" }),
          fileName: "video.mp4",
        },
      }),
    ).toThrow("unsupported speech transcription audio extension: .mp4");
    expect(() =>
      validateProviderSpeechTranscriptionRequest({
        audio: {
          content: new Blob(["x"], { type: "video/webm" }),
          fileName: "audio.wav",
        },
      }),
    ).toThrow("unsupported speech transcription audio MIME type: video/webm");
  });
});
