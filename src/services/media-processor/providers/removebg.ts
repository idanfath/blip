import { basename } from "node:path";

import {
  type FetchFunction,
  fetchWithTimeout,
} from "@src/shared/http/fetch-with-timeout.ts";

import type { RemoveBgConfig } from "../config.ts";
import type {
  ImageBackgroundRemover,
  ProviderRemoveImageBackgroundRequest,
  RemoveImageBackgroundResult,
} from "../types.ts";
import { commitImageOutput } from "./image-files.ts";
import {
  prepareBackgroundRemovalOutput,
  removeTemporaryBackgroundOutput,
  validatePngOutput,
} from "./background-removal-output.ts";

type RemoveBgDependencies = {
  fetch: FetchFunction;
};

export class RemoveBgProvider implements ImageBackgroundRemover {
  readonly config: RemoveBgConfig;
  private readonly dependencies: RemoveBgDependencies;

  constructor(
    config: RemoveBgConfig,
    dependencies: Partial<RemoveBgDependencies> = {},
  ) {
    this.config = config;
    this.dependencies = { fetch: dependencies.fetch ?? fetch };
  }

  async removeBackground(
    request: ProviderRemoveImageBackgroundRequest,
  ): Promise<RemoveImageBackgroundResult> {
    const apiKey = this.config.apiKey;

    if (!apiKey?.trim()) {
      throw new Error("remove.bg API key is not configured");
    }

    if (request.model !== undefined) {
      throw new TypeError("rembg model requires the rembg provider");
    }

    const prepared = await prepareBackgroundRemovalOutput(request);
    try {
      const form = new FormData();
      const input = Bun.file(prepared.inputPath);
      form.set(
        "image_file",
        new File([input], basename(prepared.inputPath), { type: input.type }),
      );
      form.set("size", "auto");
      form.set("format", "png");
      const startedAt = performance.now();

      let response: Response;

      try {
        response = await fetchWithTimeout(
          this.config.endpoint,
          {
            method: "POST",
            headers: { "X-Api-Key": apiKey },
            body: form,
          },
          this.config.timeoutMs,
          this.dependencies.fetch,
        );
      } catch (error) {
        if (error instanceof Error && error.name === "TimeoutError") {
          throw new Error("remove.bg background removal timed out");
        }

        throw new Error("remove.bg background removal request failed");
      }

      if (!response.ok) {
        throw new Error(
          `remove.bg background removal failed with status ${response.status}`,
        );
      }

      await Bun.write(prepared.temporaryPath, await response.arrayBuffer());
      const sizeBytes = await validatePngOutput(
        prepared.temporaryPath,
        "remove.bg",
      );
      await commitImageOutput(prepared, request.overwrite === true);

      return {
        provider: "removebg",
        operation: "removeBackground",
        inputPath: prepared.inputPath,
        outputPath: prepared.outputPath,
        format: "png",
        sizeBytes,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } finally {
      await removeTemporaryBackgroundOutput(prepared);
    }
  }
}
