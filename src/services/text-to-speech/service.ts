import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import {
  validateDeepgramTextToSpeechModel,
  type TextToSpeechConfig,
} from "./config.ts";
import type { DeepgramTextToSpeechProvider } from "./providers/deepgram.ts";
import {
  textToSpeechFormats,
  type TextToSpeechFormat,
  type TextToSpeechRequest,
  type TextToSpeechResult,
} from "./types.ts";

type DeepgramCapability = Pick<
  DeepgramTextToSpeechProvider,
  "config" | "synthesize"
>;

type TextToSpeechServiceDependencies = {
  writeOutputFile: (
    path: string,
    contents: string | Uint8Array,
    options?: WriteOutputFileOptions,
  ) => Promise<void>;
};

export class TextToSpeechService {
  private readonly dependencies: TextToSpeechServiceDependencies;

  constructor(
    readonly deepgram: DeepgramCapability,
    readonly config: Pick<TextToSpeechConfig, "outputDir" | "defaultFormat">,
    dependencies: Partial<TextToSpeechServiceDependencies> = {},
  ) {
    this.dependencies = {
      writeOutputFile: dependencies.writeOutputFile ?? writeOutputFile,
    };
  }

  async synthesize(request: TextToSpeechRequest): Promise<TextToSpeechResult> {
    const runtimeProvider = (request as { provider?: unknown }).provider;
    const runtimeModel = (request as { model?: unknown }).model;

    if (runtimeProvider !== undefined && runtimeProvider !== "deepgram") {
      throw new TypeError(`unknown text-to-speech provider: ${runtimeProvider}`);
    }

    if (runtimeModel !== undefined && request.provider === undefined) {
      throw new TypeError(
        "text-to-speech model selection requires an explicit provider",
      );
    }

    if (request.overwrite === true && request.outputPath === undefined) {
      throw new TypeError(
        "text-to-speech overwrite requires an output path",
      );
    }

    const model = validateDeepgramTextToSpeechModel(
      request.provider === "deepgram" && request.model
        ? request.model
        : this.deepgram.config.defaultModel,
    );
    const format = validateTextToSpeechFormat(
      request.format ?? this.config.defaultFormat,
    );
    const outputPath =
      request.outputPath === undefined
        ? undefined
        : validateOutputPath(request.outputPath, format);
    const result = await this.deepgram.synthesize({
      text: request.text,
      model,
      format,
      speed: request.speed,
      signal: request.signal,
    });

    if (
      result.provider !== "deepgram" ||
      result.model !== model ||
      result.format !== format
    ) {
      throw new Error("text-to-speech provider returned an inconsistent result");
    }

    if (outputPath === undefined) {
      return result;
    }

    const bytes = new Uint8Array(await result.audio.arrayBuffer());

    try {
      await this.dependencies.writeOutputFile(outputPath, bytes, {
        overwrite: request.overwrite === true,
      });
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(`text-to-speech output file already exists: ${outputPath}`);
      }

      throw error;
    }

    return { ...result, outputPath };
  }
}

export function validateTextToSpeechFormat(
  value: unknown,
): TextToSpeechFormat {
  if (
    typeof value !== "string" ||
    !(textToSpeechFormats as readonly string[]).includes(value)
  ) {
    throw new TypeError(
      `text-to-speech format must be one of: ${textToSpeechFormats.join(", ")}`,
    );
  }

  return value as TextToSpeechFormat;
}

function validateOutputPath(
  value: string,
  format: TextToSpeechFormat,
): string {
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("text-to-speech output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== `.${format}`) {
    throw new TypeError(
      `text-to-speech output path must use the .${format} extension`,
    );
  }

  return resolve(outputPath);
}
