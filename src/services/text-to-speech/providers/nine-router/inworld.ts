export const nineRouterInworldTextToSpeechMaximumCharacters = 2000;

export const knownNineRouterInworldTextToSpeechModels = [
  "inworld-tts-1.5-mini",
  "inworld-tts-1.5-max",
] as const;

export function validateNineRouterInworldTextToSpeechModel(
  value: string,
): string {
  const routeValue = value.slice("inworld/".length);
  const model = knownNineRouterInworldTextToSpeechModels.find((candidate) =>
    routeValue.startsWith(`${candidate}/`),
  );

  if (!model) {
    throw new TypeError(
      "9Router Inworld TTS model must use inworld/<model-id>/<voice-id>",
    );
  }

  const voiceId = routeValue.slice(model.length + 1);

  if (!voiceId || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(voiceId)) {
    throw new TypeError(
      "9Router Inworld TTS voice ID must contain only letters, numbers, dots, underscores, or hyphens",
    );
  }

  return `inworld/${model}/${voiceId}`;
}
