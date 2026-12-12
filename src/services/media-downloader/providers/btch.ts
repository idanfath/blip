import { basename, extname, join, resolve } from "node:path";

import {
  fetchWithTimeout,
  type FetchFunction,
} from "@src/shared/http/fetch-with-timeout.ts";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import { defaultBtchConfig, type BtchConfig } from "../config.ts";
import {
  normalizeMediaItemSelection,
  resolveMediaItemSelection,
} from "../item-selection.ts";
import type {
  BtchDownloadRequest,
  BtchDownloadResult,
  BtchMetadataRequest,
  BtchMetadataResult,
  BtchPlatform,
  BtchThreadsMetadata,
} from "../types.ts";
import {
  type MediaDownload,
  type ResolvedBtchMetadata,
  metadataFileStem,
  selectMedia,
  selectMediaItems,
  urlId,
} from "./btch-media.ts";
import {
  deduplicateThreadsMedia,
  parseMetadata,
  readThreadsCanonicalUrl,
  readThreadsEmbedMedia,
} from "./btch-metadata.ts";
import {
  detectBtchPlatform,
  isThreadsHost,
  isThreadsPostUrl,
  isThreadsResolvableUrl,
  normalizeBaseUrl,
  threadsPostId,
} from "./btch-urls.ts";

export { detectBtchPlatform };

const btchClientVersion = "6.0.37";

const endpointByPlatform: Record<BtchPlatform, string> = {
  xiaohongshu: "rednote",
  threads: "threads",
  spotify: "spotify",
};

export class BtchProvider {
  readonly config: BtchConfig;

  constructor(
    config: BtchConfig = defaultBtchConfig,
    private readonly fetchFn: FetchFunction = fetch,
  ) {
    this.config = {
      ...config,
      baseUrl: normalizeBaseUrl(config.baseUrl),
    };
  }

  async download(request: BtchDownloadRequest): Promise<BtchDownloadResult> {
    const startedAt = performance.now();
    const requestedItemSelection = request.itemSelection
      ? normalizeMediaItemSelection(request.itemSelection)
      : undefined;
    const itemExclusion = request.itemExclusion
      ? normalizeMediaItemSelection(request.itemExclusion)
      : undefined;
    const hasItemFilter =
      requestedItemSelection !== undefined || itemExclusion !== undefined;
    if (hasItemFilter && detectBtchPlatform(request.url) !== "threads") {
      throw new TypeError(
        "media item selection is supported only for Threads downloads",
      );
    }
    const resolvedMetadata = await this.resolveMetadata(request.url);
    const outputDir = resolve(request.outputDir ?? this.config.downloadDir);
    const availableMedia = selectMedia(resolvedMetadata);
    const itemSelection = hasItemFilter
      ? resolveMediaItemSelection(
          availableMedia.length,
          requestedItemSelection,
          itemExclusion,
        )
      : undefined;
    const media = itemSelection
      ? selectMediaItems(availableMedia, itemSelection)
      : availableMedia;
    const outputPaths: string[] = [];

    for (const item of media) {
      outputPaths.push(await this.downloadMedia(item, outputDir));
    }

    const result: BtchDownloadResult = {
      provider: "btch",
      platform: resolvedMetadata.platform,
      outputDir,
      outputPaths,
      durationMs: elapsedMs(startedAt),
    };

    if (request.writeMetadata) {
      await writeUniqueFile(
        outputDir,
        `${metadataFileStem(resolvedMetadata)}.json`,
        `${JSON.stringify(resolvedMetadata.metadata, null, 2)}\n`,
      );
      result.metadata = resolvedMetadata.metadata;
      result.metadataFileWritten = true;
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  async getMetadata(request: BtchMetadataRequest): Promise<BtchMetadataResult> {
    const startedAt = performance.now();
    const resolvedMetadata = await this.resolveMetadata(request.url);
    const result: BtchMetadataResult = {
      provider: "btch",
      platform: resolvedMetadata.platform,
      metadata: resolvedMetadata.metadata,
      durationMs: elapsedMs(startedAt),
    };

    if (request.outputDir !== undefined) {
      const outputDir = resolveRequiredOutputDir(request.outputDir);
      result.outputPath = await writeUniqueFile(
        outputDir,
        `${metadataFileStem(resolvedMetadata)}.json`,
        `${JSON.stringify(resolvedMetadata.metadata, null, 2)}\n`,
      );
      result.durationMs = elapsedMs(startedAt);
    }

    return result;
  }

  private async resolveMetadata(url: string): Promise<ResolvedBtchMetadata> {
    const platform = detectBtchPlatform(url);

    if (!platform) {
      throw new TypeError(
        "BTCH supports Xiaohongshu posts, Threads posts, and Spotify tracks",
      );
    }

    const sourceUrl =
      platform === "threads" ? await this.resolveThreadsUrl(url) : url.trim();
    const endpoint = endpointByPlatform[platform];
    const requestUrl = new URL(`${this.config.baseUrl}/${endpoint}`);
    requestUrl.searchParams.set("url", sourceUrl);

    let response: Response;

    try {
      response = await fetchWithTimeout(
        requestUrl,
        {
          headers: {
            "Content-Type": "application/json",
            "User-Agent": `btch/${btchClientVersion}`,
            "X-Client-Version": btchClientVersion,
          },
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("BTCH metadata request timed out");
      }

      throw new Error("BTCH metadata request failed");
    }

    if (!response.ok) {
      throw new Error(
        `BTCH metadata request failed with status ${response.status}`,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      throw new Error("BTCH returned invalid metadata JSON");
    }

    const metadata = parseMetadata(platform, payload);
    return {
      platform,
      metadata:
        metadata.platform === "threads"
          ? await this.enrichThreadsMetadata(sourceUrl, metadata)
          : metadata,
      id:
        (metadata.platform === "xiaohongshu" ? metadata.noteId : undefined) ??
        urlId(sourceUrl, platform),
    };
  }

  private async resolveThreadsUrl(value: string): Promise<string> {
    let current = new URL(value.trim());

    for (let redirectCount = 0; redirectCount <= 5; redirectCount += 1) {
      if (isThreadsPostUrl(current)) {
        return current.toString();
      }

      if (!isThreadsResolvableUrl(current)) {
        throw new TypeError("Threads URL does not resolve to a public post");
      }

      let response: Response;

      try {
        response = await fetchWithTimeout(
          current,
          {
            redirect: "manual",
            headers: {
              Accept: "text/html,application/xhtml+xml",
              "User-Agent": "Mozilla/5.0 blip",
            },
          },
          this.config.timeoutMs,
          this.fetchFn,
        );
      } catch (error) {
        if (error instanceof Error && error.name === "TimeoutError") {
          throw new Error("Threads share URL resolution timed out");
        }
        throw new Error("Threads share URL resolution failed");
      }

      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel().catch(() => {});
        const next = new URL(location, current);
        if (!isThreadsHost(next.hostname)) {
          throw new Error("Threads share URL redirected outside Threads");
        }
        current = next;
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new Error(
          `Threads share URL resolution failed with status ${response.status}`,
        );
      }

      const html = await response.text();
      const canonical = readThreadsCanonicalUrl(html);
      if (canonical && isThreadsPostUrl(canonical)) {
        return canonical.toString();
      }
      break;
    }

    throw new TypeError("Threads URL does not resolve to a public post");
  }

  private async enrichThreadsMetadata(
    sourceUrl: string,
    metadata: BtchThreadsMetadata,
  ): Promise<BtchThreadsMetadata> {
    const shortcode = threadsPostId(new URL(sourceUrl));
    if (!shortcode) {
      return metadata;
    }

    const embedUrl = new URL(
      `/t/${encodeURIComponent(shortcode)}/embed/`,
      "https://www.threads.com",
    );

    try {
      const response = await fetchWithTimeout(
        embedUrl,
        {
          headers: {
            Accept: "text/html,application/xhtml+xml",
            "User-Agent": "Mozilla/5.0 blip",
          },
        },
        this.config.timeoutMs,
        this.fetchFn,
      );
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        return metadata;
      }

      const html = await response.text();
      if (html.length > 2_000_000) {
        return metadata;
      }

      const embedMedia = readThreadsEmbedMedia(html);
      if (embedMedia.length === 0) {
        return metadata;
      }

      const media = deduplicateThreadsMedia([...embedMedia, ...metadata.media]);
      const firstImage = media.find((item) => item.type === "image");
      const firstVideo = media.find((item) => item.type === "video");

      return {
        ...metadata,
        type: media[0]?.type ?? metadata.type,
        image: firstImage?.url ?? metadata.image,
        video: firstVideo?.url ?? metadata.video,
        downloadUrl: media[0]?.url ?? metadata.downloadUrl,
        media,
      };
    } catch {
      return metadata;
    }
  }

  private async downloadMedia(
    media: MediaDownload,
    outputDir: string,
  ): Promise<string> {
    let response: Response;

    try {
      response = await fetchWithTimeout(
        media.url,
        {},
        this.config.timeoutMs,
        this.fetchFn,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error("BTCH media download timed out");
      }

      throw new Error("BTCH media download failed");
    }

    if (!response.ok) {
      throw new Error(
        `BTCH media download failed with status ${response.status}`,
      );
    }

    return writeUniqueFile(
      outputDir,
      media.fileName,
      new Uint8Array(await response.arrayBuffer()),
    );
  }
}

async function writeUniqueFile(
  outputDir: string,
  fileName: string,
  contents: string | Uint8Array,
): Promise<string> {
  const safeName = basename(fileName);
  const extension = extname(safeName);
  const stem = safeName.slice(0, safeName.length - extension.length);

  for (let index = 1; ; index += 1) {
    const candidate = index === 1 ? safeName : `${stem}-${index}${extension}`;
    const outputPath = join(outputDir, candidate);

    try {
      await writeOutputFile(outputPath, contents);
      return outputPath;
    } catch (error) {
      if (!isFileExistsError(error)) {
        throw error;
      }
    }
  }
}

function resolveRequiredOutputDir(value: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new TypeError("metadata output directory must not be empty");
  }
  return resolve(normalized);
}

function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}
