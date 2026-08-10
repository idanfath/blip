import {
  isFileExistsError,
  writeOutputFile,
  type WriteOutputFileOptions,
} from "@src/shared/files/write-output-file.ts";
import { extname, resolve } from "node:path";

import QRCode from "qrcode";

import type { GenerateQrRequest, GenerateQrResult } from "./types.ts";

type QrServiceDependencies = {
  renderTerminal: (content: string) => Promise<string>;
  renderPng: (content: string) => Promise<Uint8Array>;
  writeOutputFile: (
    path: string,
    contents: string | Uint8Array,
    options?: WriteOutputFileOptions,
  ) => Promise<void>;
};

export class QrService {
  private readonly dependencies: QrServiceDependencies;

  constructor(dependencies: Partial<QrServiceDependencies> = {}) {
    this.dependencies = {
      renderTerminal:
        dependencies.renderTerminal ??
        ((content) =>
          QRCode.toString(content, { type: "terminal", small: true })),
      renderPng:
        dependencies.renderPng ??
        ((content) => QRCode.toBuffer(content, { type: "png" })),
      writeOutputFile: dependencies.writeOutputFile ?? writeOutputFile,
    };
  }

  async generate(request: GenerateQrRequest): Promise<GenerateQrResult> {
    const content = request.content;

    if (!content.trim()) {
      throw new TypeError("QR content must not be empty");
    }

    if (request.outputPath === undefined) {
      return {
        output: "terminal",
        text: await this.dependencies.renderTerminal(content),
      };
    }

    const outputPath = validateOutputPath(request.outputPath);
    const png = await this.dependencies.renderPng(content);

    try {
      await this.dependencies.writeOutputFile(outputPath, png, {
        overwrite: request.overwrite === true,
      });
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(`QR output file already exists: ${outputPath}`);
      }

      throw error;
    }

    return {
      output: "file",
      outputPath,
    };
  }
}

function validateOutputPath(value: string): string {
  const outputPath = value.trim();

  if (!outputPath) {
    throw new TypeError("QR output path must not be empty");
  }

  if (extname(outputPath).toLowerCase() !== ".png") {
    throw new TypeError("QR output path must use the .png extension");
  }

  return resolve(outputPath);
}
