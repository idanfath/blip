import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

import { PdfcpuProvider } from "@src/services/document-processor/index.ts";

const pdfcpu = Bun.which("pdfcpu");
let temporaryDirectory: string | undefined;

afterAll(async () => {
  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test.skipIf(!pdfcpu)(
  "pdfcpu runtime supports inspect, page transforms, and image PDF creation",
  async () => {
    if (!pdfcpu) throw new Error("pdfcpu is unavailable");
    temporaryDirectory = await mkdtemp(join(tmpdir(), "blip-pdfcpu-runtime-"));
    const firstImage = join(temporaryDirectory, "1.png");
    const secondImage = join(temporaryDirectory, "2.png");
    await writePng(firstImage, 255);
    await writePng(secondImage, 128);

    const provider = new PdfcpuProvider({
      binary: pdfcpu,
      timeoutMs: 30_000,
    });
    const created = await provider.create({
      inputPaths: [firstImage, secondImage],
      outputPath: join(temporaryDirectory, "created.pdf"),
    });
    const inspection = await provider.inspect({
      inputPath: created.outputPath,
    });
    expect(inspection.pageCount).toBe(2);
    await expect(
      provider.validate({ inputPath: created.outputPath, mode: "strict" }),
    ).resolves.toMatchObject({ valid: true, mode: "strict" });

    const metadata = await provider.setMetadata({
      inputPath: created.outputPath,
      title: "Runtime PDF",
      author: "Blip",
      keywords: ["runtime", "test"],
      properties: { suite: "document-processor" },
    });
    const metadataInspection = await provider.inspect({
      inputPath: metadata.outputPath,
    });
    expect(metadataInspection).toMatchObject({
      title: "Runtime PDF",
      author: "Blip",
      keywords: ["runtime", "test"],
      properties: { suite: "document-processor" },
    });

    const metadataRemoved = await provider.removeMetadata({
      inputPath: metadata.outputPath,
      all: true,
    });
    const removedMetadataInspection = await provider.inspect({
      inputPath: metadataRemoved.outputPath,
    });
    expect(removedMetadataInspection.title).toBeUndefined();
    expect(removedMetadataInspection.author).toBeUndefined();
    expect(removedMetadataInspection.keywords).toEqual([]);
    expect(removedMetadataInspection.properties).toEqual({});

    const extracted = await provider.extract({
      inputPath: created.outputPath,
      pages: "2",
    });
    expect(
      (await provider.inspect({ inputPath: extracted.outputPath })).pageCount,
    ).toBe(1);

    const removed = await provider.remove({
      inputPath: created.outputPath,
      pages: "2",
    });
    expect(
      (await provider.inspect({ inputPath: removed.outputPath })).pageCount,
    ).toBe(1);

    const reordered = await provider.reorder({
      inputPath: created.outputPath,
      pages: "2,1",
    });
    expect(
      (await provider.inspect({ inputPath: reordered.outputPath })).pageCount,
    ).toBe(2);
  },
  30_000,
);

async function writePng(path: string, value: number): Promise<void> {
  await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: value, g: value, b: value },
    },
  })
    .png()
    .toFile(path);
}
