import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";
import {
  defaultTikwmConfig,
  isTikTokPostUrl,
  TikwmProvider,
} from "@src/services/media-downloader/index.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("TikwmProvider", () => {
  test("detects only supported TikTok post and short-link URLs", () => {
    for (const url of [
      "https://www.tiktok.com/@person/video/7673182947079474454",
      "https://m.tiktok.com/@person/photo/7673483174386846984?image_index=3",
      "https://www.tiktok.com/@person/story/7673660154054708498",
      "https://vm.tiktok.com/ZMexample/",
      "https://vt.tiktok.com/ZMexample/",
      "https://www.tiktok.com/t/ZMexample/",
    ]) {
      expect(isTikTokPostUrl(url)).toBe(true);
    }

    for (const url of [
      "https://www.tiktok.com/@person",
      "https://www.tiktok.com/tag/music",
      "https://tiktok.com.evil.example/@person/video/123",
      "ftp://www.tiktok.com/@person/video/123",
      "not a URL",
    ]) {
      expect(isTikTokPostUrl(url)).toBe(false);
    }
  });

  test("requests HD metadata and normalizes a video story", async () => {
    const calls: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      calls.push(url);
      const requestUrl = new URL(url);
      expect(requestUrl.pathname).toBe("/api/");
      expect(requestUrl.searchParams.get("url")).toBe(
        "https://www.tiktok.com/@person/video/7673660154054708498",
      );
      expect(requestUrl.searchParams.get("hd")).toBe("1");
      return apiResponse({
        ...videoData,
        id: "7673660154054708498",
        title: "Story title",
        content_desc: ["Story title", "", "#tag"],
        is_story: true,
      });
    });

    const result = await provider.getMetadata({
      url: "https://www.tiktok.com/@person/video/7673660154054708498",
    });

    expect(calls).toHaveLength(1);
    expect(result.metadata).toEqual({
      platform: "tiktok",
      postId: "7673660154054708498",
      mediaType: "video",
      isStory: true,
      images: [],
      caption: "Story title",
      contentDescription: ["Story title", "#tag"],
      region: "ID",
      durationSeconds: 5,
      createdAt: 1_786_663_239,
      cover: "https://cdn.example/cover.jpg",
      dynamicCover: "https://cdn.example/dynamic.webp",
      originalCover: "https://cdn.example/original.webp",
      video: {
        standardUrl: "https://cdn.example/video-standard",
        watermarkedUrl: "https://cdn.example/video-watermarked",
        hdUrl: "https://cdn.example/video-hd",
        standardSize: 73_285,
        watermarkedSize: 180_912,
        hdSize: 73_285,
      },
      author: {
        id: "6846334033459381250",
        username: "person",
        nickname: "Person",
        avatar: "https://cdn.example/avatar.jpg",
      },
      music: {
        id: "7401468447853153057",
        title: "Original sound",
        author: "Artist",
        album: "Album",
        durationSeconds: 58,
        original: true,
        cover: "https://cdn.example/music-cover.jpg",
        url: "https://cdn.example/music",
      },
      engagement: {
        views: 106,
        likes: 2,
        comments: 3,
        shares: 4,
        downloads: 5,
        collects: 6,
      },
    });
  });

  test("downloads selected carousel images and source music", async () => {
    const outputDir = join(await makeTemporaryDirectory(), "nested");
    const downloaded: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://tikwm.example/api/")) {
        return apiResponse({
          ...videoData,
          id: "7673483174386846984",
          duration: 0,
          images: [
            "https://cdn.example/image-1",
            "https://cdn.example/image-2",
            "https://cdn.example/image-3",
          ],
        });
      }

      downloaded.push(url);
      if (url === "https://cdn.example/music") {
        return mediaResponse([9, 8, 7], "audio/mpeg");
      }
      return mediaResponse([1, 2, 3], "image/webp");
    });

    const result = await provider.download({
      url: "https://www.tiktok.com/@person/photo/7673483174386846984",
      outputDir,
      itemSelection: [{ start: 1, end: 3 }],
      itemExclusion: [{ start: 2, end: 2 }],
      downloadMusic: true,
      writeMetadata: true,
    });

    expect(downloaded).toEqual([
      "https://cdn.example/image-1",
      "https://cdn.example/image-3",
      "https://cdn.example/music",
    ]);
    expect(result.outputPaths).toEqual([
      join(outputDir, "tiktok-7673483174386846984-1.webp"),
      join(outputDir, "tiktok-7673483174386846984-3.webp"),
      join(outputDir, "tiktok-7673483174386846984-music.mp3"),
    ]);
    expect(result.metadata?.mediaType).toBe("carousel");
    expect(result.metadataFileWritten).toBe(true);
    expect(
      await Bun.file(
        join(outputDir, "tiktok-7673483174386846984.json"),
      ).exists(),
    ).toBe(true);
  });

  test("selects requested video quality and preserves existing files", async () => {
    const outputDir = await makeTemporaryDirectory();
    await writeFile(join(outputDir, "tiktok-7673182947079474454.mp4"), "old");
    const downloaded: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://tikwm.example/api/")) {
        return apiResponse(videoData);
      }
      downloaded.push(url);
      return mediaResponse([1, 2, 3], "video/mp4; charset=binary");
    });

    const result = await provider.download({
      url: "https://www.tiktok.com/@person/video/7673182947079474454",
      outputDir,
      videoQuality: "hd",
    });

    expect(downloaded).toEqual(["https://cdn.example/video-hd"]);
    expect(result.outputPaths).toEqual([
      join(outputDir, "tiktok-7673182947079474454-2.mp4"),
    ]);
    expect(
      await Bun.file(join(outputDir, "tiktok-7673182947079474454.mp4")).text(),
    ).toBe("old");
  });

  test("selects standard and watermarked video and falls back from missing HD", async () => {
    for (const [quality, expectedUrl, expectedName, hdplay] of [
      [
        "standard",
        "https://cdn.example/video-standard",
        "tiktok-7673182947079474454-standard.mp4",
        "https://cdn.example/video-hd",
      ],
      [
        "watermarked",
        "https://cdn.example/video-watermarked",
        "tiktok-7673182947079474454-watermarked.mp4",
        "https://cdn.example/video-hd",
      ],
      [
        "hd",
        "https://cdn.example/video-standard",
        "tiktok-7673182947079474454.mp4",
        undefined,
      ],
    ] as const) {
      const outputDir = await makeTemporaryDirectory();
      const downloaded: string[] = [];
      const provider = createProvider(async (input) => {
        const url = String(input);
        if (url.startsWith("https://tikwm.example/api/")) {
          return apiResponse({ ...videoData, hdplay });
        }
        downloaded.push(url);
        return mediaResponse([1], "video/mp4");
      });

      const result = await provider.download({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        outputDir,
        videoQuality: quality,
      });

      expect(downloaded).toEqual([expectedUrl]);
      expect(result.outputPaths).toEqual([join(outputDir, expectedName)]);
    }
  });

  test("downloads only source music when requested", async () => {
    const outputDir = await makeTemporaryDirectory();
    const downloaded: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://tikwm.example/api/")) {
        return apiResponse(videoData);
      }
      downloaded.push(url);
      return mediaResponse([1], "audio/mp4");
    });

    const result = await provider.download({
      url: "https://www.tiktok.com/@person/video/7673182947079474454",
      outputDir,
      musicOnly: true,
    });

    expect(downloaded).toEqual(["https://cdn.example/music"]);
    expect(result.outputPaths).toEqual([
      join(outputDir, "tiktok-7673182947079474454-music.m4a"),
    ]);
  });

  test("rejects incompatible post options after one metadata request", async () => {
    let requests = 0;
    const videoProvider = createProvider(async () => {
      requests += 1;
      return apiResponse(videoData);
    });
    await expect(
      videoProvider.download({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        itemSelection: [{ start: 1, end: 1 }],
      }),
    ).rejects.toThrow("item selection is supported only for photo posts");

    const carouselProvider = createProvider(async () => {
      requests += 1;
      return apiResponse({
        ...videoData,
        images: ["https://cdn.example/image-1"],
      });
    });
    await expect(
      carouselProvider.download({
        url: "https://www.tiktok.com/@person/photo/7673483174386846984",
        videoQuality: "standard",
      }),
    ).rejects.toThrow("quality selection is supported only for videos");
    expect(requests).toBe(2);
  });

  test("rejects invalid, failed, unsafe, and rate-limited responses", async () => {
    let fetched = false;
    const invalidUrlProvider = createProvider(async () => {
      fetched = true;
      throw new Error("unexpected request");
    });
    await expect(
      invalidUrlProvider.getMetadata({ url: "https://www.tiktok.com/@person" }),
    ).rejects.toThrow("supports public TikTok");
    expect(fetched).toBe(false);

    await expect(
      createProvider(async () =>
        Response.json({ code: -1, msg: "invalid URL" }),
      ).getMetadata({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
      }),
    ).rejects.toThrow("unsuccessful response: invalid URL");

    await expect(
      createProvider(
        async () => new Response("busy", { status: 429 }),
      ).getMetadata({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
      }),
    ).rejects.toThrow("rate limited");

    await expect(
      createProvider(async () =>
        apiResponse({
          ...videoData,
          play: "https://localhost./private.mp4",
          wmplay: undefined,
          hdplay: undefined,
        }),
      ).getMetadata({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
      }),
    ).rejects.toThrow("did not include downloadable video");

    await expect(
      createProvider(async () =>
        apiResponse({
          ...videoData,
          images: ["https://localhost./private.jpg"],
        }),
      ).getMetadata({
        url: "https://www.tiktok.com/@person/photo/7673483174386846984",
      }),
    ).rejects.toThrow("did not include downloadable images");
  });

  test("maps metadata timeout and invalid JSON failures", async () => {
    await expect(
      createProvider(async () => {
        const error = new Error("timed out");
        error.name = "TimeoutError";
        throw error;
      }).getMetadata({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
      }),
    ).rejects.toThrow("metadata request timed out");

    await expect(
      createProvider(
        async () =>
          new Response("not JSON", {
            headers: { "content-type": "application/json" },
          }),
      ).getMetadata({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
      }),
    ).rejects.toThrow("returned invalid metadata JSON");

    await expect(
      createProvider(
        async () =>
          new Response(timeoutStream(), {
            headers: { "content-type": "application/json" },
          }),
      ).getMetadata({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
      }),
    ).rejects.toThrow("metadata request timed out");
  });

  test("disables redirects when downloading returned media", async () => {
    const outputDir = await makeTemporaryDirectory();
    const provider = createProvider(async (input, init) => {
      if (String(input).startsWith("https://tikwm.example/api/")) {
        return apiResponse(videoData);
      }
      expect(init?.redirect).toBe("error");
      return mediaResponse([1], "video/mp4");
    });

    await provider.download({
      url: "https://www.tiktok.com/@person/video/7673182947079474454",
      outputDir,
    });
  });

  test("maps media body timeouts and removes incomplete output", async () => {
    const outputDir = await makeTemporaryDirectory();
    const provider = createProvider(async (input) =>
      String(input).startsWith("https://tikwm.example/api/")
        ? apiResponse(videoData)
        : new Response(timeoutStream(), {
            headers: { "content-type": "video/mp4" },
          }),
    );

    await expect(
      provider.download({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        outputDir,
      }),
    ).rejects.toThrow("video download timed out");
    expect(
      await Bun.file(
        join(outputDir, "tiktok-7673182947079474454.mp4"),
      ).exists(),
    ).toBe(false);
  });

  test("reindexes valid carousel images after unsafe URLs are removed", async () => {
    const outputDir = await makeTemporaryDirectory();
    const downloaded: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://tikwm.example/api/")) {
        return apiResponse({
          ...videoData,
          images: [
            "https://cdn.example/image-1",
            "https://localhost./private.jpg",
            "https://cdn.example/image-3",
          ],
        });
      }
      downloaded.push(url);
      return mediaResponse([1], "image/webp");
    });

    const result = await provider.download({
      url: "https://www.tiktok.com/@person/photo/7673483174386846984",
      outputDir,
      itemSelection: [{ start: 2, end: 2 }],
    });

    expect(downloaded).toEqual(["https://cdn.example/image-3"]);
    expect(result.outputPaths).toEqual([
      join(outputDir, "tiktok-7673182947079474454-2.webp"),
    ]);
  });

  test("removes invalid MP4 output while preserving an existing file", async () => {
    const outputDir = await makeTemporaryDirectory();
    const fileName = `tiktok-${videoData.id}.mp4`;
    const existing = join(outputDir, fileName);
    await writeFile(existing, "original");
    const provider = createProvider(async (input) =>
      String(input).startsWith("https://tikwm.example/api/")
        ? apiResponse(videoData)
        : new Response("invalid signature", {
            headers: { "content-type": "video/mp4" },
          }),
    );

    await expect(
      provider.download({
        url: `https://www.tiktok.com/@person/video/${videoData.id}`,
        outputDir,
      }),
    ).rejects.toThrow("TikWM video download returned invalid media");
    expect(await readdir(outputDir)).toEqual([fileName]);
    expect(await Bun.file(existing).text()).toBe("original");
  });

  test("rejects unsupported media content types and empty downloads", async () => {
    const outputDir = await makeTemporaryDirectory();
    const createDownloadProvider = (response: Response) =>
      createProvider(async (input) =>
        String(input).startsWith("https://tikwm.example/api/")
          ? apiResponse(videoData)
          : response,
      );

    await expect(
      createDownloadProvider(
        new Response("html", { headers: { "content-type": "text/html" } }),
      ).download({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        outputDir,
      }),
    ).rejects.toThrow("unsupported content type: text/html");

    await expect(
      createDownloadProvider(
        new Response(new Uint8Array(), {
          headers: { "content-type": "video/mp4" },
        }),
      ).download({
        url: "https://www.tiktok.com/@person/video/7673182947079474454",
        outputDir,
      }),
    ).rejects.toThrow("returned an empty file");
  });
});

const videoData = {
  id: "7673182947079474454",
  region: "ID",
  title: "Video title",
  content_desc: [],
  cover: "https://cdn.example/cover.jpg",
  ai_dynamic_cover: "https://cdn.example/dynamic.webp",
  origin_cover: "https://cdn.example/original.webp",
  duration: 5,
  play: "https://cdn.example/video-standard",
  wmplay: "https://cdn.example/video-watermarked",
  hdplay: "https://cdn.example/video-hd",
  size: 73_285,
  wm_size: 180_912,
  hd_size: 73_285,
  music: "https://cdn.example/music",
  music_info: {
    id: "7401468447853153057",
    title: "Original sound",
    play: "https://cdn.example/music",
    cover: "https://cdn.example/music-cover.jpg",
    author: "Artist",
    original: true,
    duration: 58,
    album: "Album",
  },
  play_count: 106,
  digg_count: 2,
  comment_count: 3,
  share_count: 4,
  download_count: 5,
  collect_count: 6,
  create_time: 1_786_663_239,
  author: {
    id: "6846334033459381250",
    unique_id: "person",
    nickname: "Person",
    avatar: "https://cdn.example/avatar.jpg",
  },
  is_story: false,
};

function createProvider(fetchFn: FetchFunction): TikwmProvider {
  return new TikwmProvider(
    { ...defaultTikwmConfig, baseUrl: "https://tikwm.example" },
    fetchFn,
  );
}

function apiResponse(data: object): Response {
  return Response.json({ code: 0, msg: "success", data });
}

function mediaResponse(bytes: number[], contentType: string): Response {
  const normalized = contentType.split(";", 1)[0];
  const signature =
    normalized === "video/mp4" || normalized === "audio/mp4"
      ? [0, 0, 0, 24, 102, 116, 121, 112]
      : normalized === "audio/mpeg"
        ? [73, 68, 51]
        : normalized === "image/webp"
          ? [82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]
          : [];
  return new Response(new Uint8Array([...signature, ...bytes]), {
    headers: { "content-type": contentType },
  });
}

function timeoutStream(): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      const error = new Error("timed out");
      error.name = "TimeoutError";
      controller.error(error);
    },
  });
}

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-tikwm-test-"));
  temporaryDirectories.push(path);
  return path;
}
