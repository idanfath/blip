import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import { defaultTikwmConfig, type TikwmConfig } from "../config.ts";
import { normalizeMediaItemSelection } from "../item-selection.ts";
import type {
  TikwmDownloadRequest,
  TikwmDownloadResult,
  TikwmMetadata,
  TikwmMetadataRequest,
  TikwmMetadataResult,
} from "../types.ts";
import {
  extensionForDownload,
  fileNameForDownload,
  resolveOutputDir,
  writeMetadataFile,
  writeUniqueMediaFile,
} from "./tikwm-files.ts";
import {
  type TikwmDownloadItem,
  selectMusic,
  selectPrimaryMedia,
  validateMusicOptions,
} from "./tikwm-media.ts";
import { parseResponse } from "./tikwm-metadata.ts";
import { normalizeBaseUrl, normalizeTikTokPostUrl } from "./tikwm-urls.ts";

export { isTikTokPostUrl } from "./tikwm-urls.ts";

export class TikwmProvider {
  readonly config: TikwmConfig;

  constructor(
    config: TikwmConfig = defaultTikwmConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {
    this.config = {
      ...config,
      baseUrl: normalizeBaseUrl(config.baseUrl),
    };
  }

  async download(request: TikwmDownloadRequest): Promise<TikwmDownloadResult> {
    const startedAt = performance.now();
    validateMusicOptions(request);
    const requestedItemSelection = request.itemSelection
      ? normalizeMediaItemSelection(request.itemSelection)
      : undefined;
    const itemExclusion = request.itemExclusion
      ? normalizeMediaItemSelection(request.itemExclusion)
      : undefined;
    const metadata = await this.resolveMetadata(request.url);
    if (
      metadata.mediaType === "carousel" &&
      request.videoQuality !== undefined
    ) {
      throw new TypeError(
        "TikWM quality selection is supported only for videos",
      );
    }
    const outputDir = resolveOutputDir(
      request.outputDir ?? this.config.downloadDir,
    );
    const primaryMedia = request.musicOnly
      ? []
      : selectPrimaryMedia(
          metadata,
          request.videoQuality ?? "hd",
          requestedItemSelection,
          itemExclusion,
        );
    const music =
      request.downloadMusic || request.musicOnly
        ? selectMusic(metadata)
        : undefined;
    const outputPaths: string[] = [];

    for (const item of music ? [...primaryMedia, music] : primaryMedia) {
      outputPaths.push(
        await this.downloadMedia(item, metadata.postId, outputDir),
      );
    }

    const result: TikwmDownloadResult = {
      provider: "tikwm",
      outputDir,
      outputPaths,
      durationMs: elapsedMs(startedAt),
    };

    if (request.writeMetadata) {
      await writeMetadataFile(outputDir, metadata);
      result.metadata = metadata;
      result.metadataFileWritten = true;
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  async getMetadata(
    request: TikwmMetadataRequest,
  ): Promise<TikwmMetadataResult> {
    const startedAt = performance.now();
    const metadata = await this.resolveMetadata(request.url);
    const result: TikwmMetadataResult = {
      provider: "tikwm",
      metadata,
      durationMs: elapsedMs(startedAt),
    };

    if (request.outputDir !== undefined) {
      const outputDir = resolveOutputDir(request.outputDir);
      result.outputPath = await writeMetadataFile(outputDir, metadata);
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  private async resolveMetadata(url: string): Promise<TikwmMetadata> {
    const sourceUrl = normalizeTikTokPostUrl(url);
    const requestUrl = new URL("api/", `${this.config.baseUrl}/`);
    requestUrl.searchParams.set("url", sourceUrl);
    requestUrl.searchParams.set("hd", "1");

    let response: Response;

    try {
      response = await fetchWithTimeout(
        requestUrl,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "blip",
          },
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("TikWM metadata request timed out");
      }

      throw new Error("TikWM metadata request failed");
    }

    if (response.status === 429) {
      await response.body?.cancel().catch(() => {});
      throw new Error("TikWM metadata request was rate limited");
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `TikWM metadata request failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new Error("TikWM metadata request timed out");
      }
      throw new Error("TikWM returned invalid metadata JSON");
    }

    return parseResponse(payload);
  }

  private async downloadMedia(
    media: TikwmDownloadItem,
    postId: string,
    outputDir: string,
  ): Promise<string> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        media.url,
        { headers: { "User-Agent": "blip" }, redirect: "error" },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(`TikWM ${media.type} download timed out`);
      }

      throw new Error(`TikWM ${media.type} download failed`);
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `TikWM ${media.type} download failed with status ${response.status}`,
      );
    }

    let extension: string;
    try {
      extension = extensionForDownload(
        media,
        response.headers.get("content-type"),
      );
    } catch (error) {
      await response.body?.cancel().catch(() => {});
      throw error;
    }

    try {
      return await writeUniqueMediaFile(
        outputDir,
        fileNameForDownload(media, postId, extension),
        response,
        media.type,
        extension,
      );
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new Error(`TikWM ${media.type} download timed out`);
      }
      throw error;
    }
  }
}

function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}
