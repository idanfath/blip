export const nineRouterEdgeTextToSpeechMaximumCharacters = 2000;

export function validateNineRouterEdgeTextToSpeechModel(
  value: string,
): string {
  const voiceId = value.slice("edge-tts/".length);

  if (!voiceId || !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+$/.test(voiceId)) {
    throw new TypeError(
      "9Router Edge TTS model must use edge-tts/<voice-id>",
    );
  }

  return `edge-tts/${voiceId}`;
}
