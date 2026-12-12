import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { FetchFunction } from "@src/shared/http/fetch-with-timeout.ts";
import {
  BtchProvider,
  defaultBtchConfig,
  detectBtchPlatform,
} from "@src/services/media-downloader/index.ts";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("BtchProvider", () => {
  test("detects only supported BTCH URL shapes", () => {
    expect(
      detectBtchPlatform("https://www.threads.com/@person/post/ABC123"),
    ).toBe("threads");
    expect(detectBtchPlatform("https://www.threads.com/t/ABC123")).toBe(
      "threads",
    );
    expect(detectBtchPlatform("https://www.threads.com/share/ABC123")).toBe(
      "threads",
    );
    expect(
      detectBtchPlatform("https://www.xiaohongshu.com/explore/ABC123"),
    ).toBe("xiaohongshu");
    expect(detectBtchPlatform("https://xhslink.com/o/ABC123")).toBe(
      "xiaohongshu",
    );
    expect(detectBtchPlatform("https://open.spotify.com/track/ABC123")).toBe(
      "spotify",
    );
    expect(
      detectBtchPlatform("https://open.spotify.com/album/ABC123"),
    ).toBeUndefined();
    expect(
      detectBtchPlatform("https://www.threads.com/@person"),
    ).toBeUndefined();
  });

  test("normalizes Xiaohongshu metadata", async () => {
    const provider = createProvider(async () =>
      Response.json({
        status: true,
        result: {
          noteId: "note-1",
          author: {
            id: "user-1",
            nickname: "Person",
            avatar: "https://example.com/avatar.jpg",
            profileUrl: "https://www.xiaohongshu.com/user/profile/user-1",
          },
          title: "Title",
          desc: "Description",
          engagement: { likes: 10, comments: 2, collects: 3, shares: 1 },
          images: ["https://example.com/image.jpg"],
          downloads: [],
        },
      }),
    );

    const result = await provider.getMetadata({
      url: "https://www.xiaohongshu.com/explore/note-1",
    });

    expect(result.platform).toBe("xiaohongshu");
    expect(result.metadata).toEqual({
      platform: "xiaohongshu",
      noteId: "note-1",
      author: {
        id: "user-1",
        nickname: "Person",
        avatar: "https://example.com/avatar.jpg",
        profileUrl: "https://www.xiaohongshu.com/user/profile/user-1",
      },
      title: "Title",
      description: "Description",
      engagement: { likes: 10, comments: 2, collects: 3, shares: 1 },
      images: ["https://example.com/image.jpg"],
      downloads: [],
    });
  });

  test("downloads Threads media and writes metadata", async () => {
    const outputDir = await makeTemporaryDirectory();
    const calls: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://backend.example/threads?")) {
        return Response.json({
          status: true,
          type: "image",
          image: "https://cdn.example/post.webp",
          download: "https://cdn.example/post.webp",
        });
      }
      if (url === "https://www.threads.com/t/ABC123/embed/") {
        return new Response(
          '<div class="MediaScrollImageContainer"><img class="img" src="https://cdn.example/post.webp" /></div>',
          { status: 200 },
        );
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    });

    const result = await provider.download({
      url: "https://www.threads.com/@person/post/ABC123",
      outputDir,
      writeMetadata: true,
    });

    expect(result.platform).toBe("threads");
    expect(result.outputPaths).toEqual([
      join(outputDir, "threads-ABC123.webp"),
    ]);
    expect(result.metadataFileWritten).toBe(true);
    expect(
      await Bun.file(join(outputDir, "threads-ABC123.webp")).bytes(),
    ).toEqual(new Uint8Array([1, 2, 3]));
    expect(
      await Bun.file(join(outputDir, "threads-ABC123.json")).exists(),
    ).toBe(true);
    expect(calls).toHaveLength(3);
  });

  test("resolves Threads short share URLs before calling BTCH", async () => {
    const calls: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://www.threads.com/t/ABC123") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://www.threads.com/@person/post/ABC123" },
        });
      }
      if (url.startsWith("https://backend.example/threads?")) {
        expect(url).toContain(
          encodeURIComponent("https://www.threads.com/@person/post/ABC123"),
        );
        return Response.json({
          status: true,
          type: "image",
          image: "https://cdn.example/post.webp",
        });
      }
      if (url === "https://www.threads.com/t/ABC123/embed/") {
        return new Response(
          '<div class="MediaScrollImageContainer"><img class="img" src="https://cdn.example/post.webp" /></div>',
          { status: 200 },
        );
      }
      throw new Error(`unexpected request: ${url}`);
    });

    const result = await provider.getMetadata({
      url: "https://www.threads.com/t/ABC123",
    });

    expect(result.platform).toBe("threads");
    expect(result.metadata).toMatchObject({
      platform: "threads",
      media: [{ type: "image", url: "https://cdn.example/post.webp" }],
    });
    expect(calls).toHaveLength(3);
  });

  test("downloads every Threads carousel image from the public embed", async () => {
    const outputDir = await makeTemporaryDirectory();
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://backend.example/threads?")) {
        return Response.json({
          status: true,
          type: "image",
          image: "https://btch-cdn.example/media/first.webp?size=150",
        });
      }
      if (url === "https://www.threads.com/t/ABC123/embed/") {
        return new Response(
          [
            '<div class="MediaScrollImageContainer"><img class="img" src="https://cdn.example/media/first.webp?x=1&amp;y=2" /></div>',
            '<div class="MediaScrollImageContainer"><img class="img" src="https://cdn.example/media/second.webp?x=1&amp;y=2" /></div>',
          ].join(""),
          { status: 200 },
        );
      }
      if (url.startsWith("https://cdn.example/media/")) {
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }
      throw new Error(`unexpected request: ${url}`);
    });

    const result = await provider.download({
      url: "https://www.threads.com/@person/post/ABC123",
      outputDir,
      writeMetadata: true,
    });

    expect(result.outputPaths).toEqual([
      join(outputDir, "threads-ABC123-1.webp"),
      join(outputDir, "threads-ABC123-2.webp"),
    ]);
    expect(result.metadata).toMatchObject({
      platform: "threads",
      media: [
        { type: "image", url: "https://cdn.example/media/first.webp?x=1&y=2" },
        { type: "image", url: "https://cdn.example/media/second.webp?x=1&y=2" },
      ],
    });
  });

  test("downloads only selected Threads carousel items", async () => {
    const outputDir = await makeTemporaryDirectory();
    const downloaded: string[] = [];
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://backend.example/threads?")) {
        return Response.json({
          status: true,
          type: "image",
          image: "https://cdn.example/media/first.webp",
        });
      }
      if (url === "https://www.threads.com/t/ABC123/embed/") {
        return new Response(
          ["first", "second", "third"]
            .map(
              (name) =>
                `<div class="MediaScrollImageContainer"><img class="img" src="https://cdn.example/media/${name}.webp" /></div>`,
            )
            .join(""),
          { status: 200 },
        );
      }
      if (url.startsWith("https://cdn.example/media/")) {
        downloaded.push(url);
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }
      throw new Error(`unexpected request: ${url}`);
    });

    const result = await provider.download({
      url: "https://www.threads.com/@person/post/ABC123",
      outputDir,
      itemSelection: [{ start: 1, end: 3 }],
      itemExclusion: [{ start: 1, end: 1 }],
    });

    expect(downloaded).toEqual([
      "https://cdn.example/media/second.webp",
      "https://cdn.example/media/third.webp",
    ]);
    expect(result.outputPaths).toEqual([
      join(outputDir, "threads-ABC123-2.webp"),
      join(outputDir, "threads-ABC123-3.webp"),
    ]);
  });

  test("rejects item selection for other BTCH platforms before fetching", async () => {
    let fetched = false;
    const provider = createProvider(async () => {
      fetched = true;
      throw new Error("unexpected request");
    });

    await expect(
      provider.download({
        url: "https://www.xiaohongshu.com/explore/ABC123",
        itemExclusion: [{ start: 1, end: 1 }],
      }),
    ).rejects.toThrow(
      "media item selection is supported only for Threads downloads",
    );
    expect(fetched).toBe(false);
  });

  test("rejects local media URLs returned by BTCH", async () => {
    const provider = createProvider(async () =>
      Response.json({
        status: true,
        type: "image",
        image: "http://127.0.0.1/private.jpg",
      }),
    );

    await expect(
      provider.getMetadata({
        url: "https://www.threads.com/@person/post/ABC123",
      }),
    ).rejects.toThrow("invalid Threads metadata");
  });

  test("rejects off-site Threads redirects before following them", async () => {
    const requests: string[] = [];
    const provider = createProvider(async (input) => {
      requests.push(String(input));
      return Response.redirect(
        "https://threads.com.example/@person/post/ABC123",
      );
    });
    const url = "https://www.threads.net/t/ABC123";
    await expect(provider.getMetadata({ url })).rejects.toThrow(
      "Threads share URL redirected outside Threads",
    );
    expect(requests).toEqual([url]);
  });

  test("selects highest Spotify quality", async () => {
    const outputDir = await makeTemporaryDirectory();
    const provider = createProvider(async (input) => {
      const url = String(input);
      if (url.startsWith("https://backend.example/spotify?")) {
        return Response.json({
          status: true,
          res_data: {
            title: "Track",
            duration: 123,
            formats: [
              {
                url: "https://cdn.example/128.mp3",
                quality: "128kbps",
                ext: "mp3",
              },
              {
                url: "https://cdn.example/320.mp3",
                quality: "320kbps",
                ext: "mp3",
              },
            ],
          },
        });
      }
      expect(url).toBe("https://cdn.example/320.mp3");
      return new Response(new Uint8Array([4, 5, 6]), { status: 200 });
    });

    const result = await provider.download({
      url: "https://open.spotify.com/track/TRACK1",
      outputDir,
    });

    expect(result.outputPaths).toEqual([join(outputDir, "spotify-TRACK1.mp3")]);
  });
});

function createProvider(fetchFn: FetchFunction): BtchProvider {
  return new BtchProvider(
    {
      ...defaultBtchConfig,
      baseUrl: "https://backend.example",
    },
    fetchFn,
  );
}

async function makeTemporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "blip-btch-test-"));
  temporaryDirectories.push(path);
  return path;
}
