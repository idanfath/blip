import { createBlip } from "@src/bootstrap.ts";
import { randomUUID } from "node:crypto";
import { mkdir, rm, rmdir, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import {
  commitStagedFiles,
  readPathMetadata,
  type StagedFile,
} from "@src/shared/files/commit-staged-files.ts";
import { isFileExistsError } from "@src/shared/files/write-output-file.ts";
import type {
  ParseDocumentRequest,
  ParsedDocument,
  ParsedImageAsset,
} from "@src/services/parser/index.ts";
import { rewriteMarkdownImageReferences } from "@src/services/parser/validation.ts";

import { CliUsageError } from "../errors.ts";
import {
  parseParseCommand,
  type ParsedParseCommand,
  type ParseOutputFormat,
} from "./parse-options.ts";

export {
  parseParseCommand,
  parseOutputFormats,
  type ParsedParseCommand,
  type ParseOutputFormat,
} from "./parse-options.ts";

type FormatParseResultOptions = {
  outputPath?: string;
  imageOutputDir?: string;
};

export async function runParse(args: readonly string[]): Promise<number> {
  const parsed = parseParseCommand(args);
  const outputPath = parsed.outputPath
    ? resolve(parsed.outputPath.trim())
    : undefined;
  const imageOutputDir = parsed.imageOutputDir
    ? resolve(parsed.imageOutputDir.trim())
    : undefined;

  await validateOutputTargets(outputPath, imageOutputDir, parsed.overwrite);

  const request = buildParseRequest(parsed);
  const result = await createBlip().parser.parse(request);
  const output = formatParseResult(result, parsed.format, {
    outputPath,
    imageOutputDir,
  });

  if (!outputPath) {
    process.stdout.write(output);
    return 0;
  }

  await writeParseOutput(
    outputPath,
    output,
    imageOutputDir,
    result.images ?? [],
    parsed.overwrite,
  );

  process.stdout.write(`${outputPath}\n`);
  return 0;
}

function buildParseRequest(parsed: ParsedParseCommand): ParseDocumentRequest {
  const commonRequest = {
    inputPath: parsed.inputPath,
    pages: parsed.pages,
    extractImages: parsed.imageOutputDir !== undefined,
  };

  if (parsed.provider === "llamaparse") {
    return {
      ...commonRequest,
      provider: "llamaparse",
      tier: parsed.tier,
      version: parsed.version,
      prompt: parsed.prompt,
    };
  }
  if (parsed.provider === "markitdown") {
    return { ...commonRequest, provider: "markitdown" };
  }
  if (parsed.provider === "paddleocr") {
    return {
      ...commonRequest,
      provider: "paddleocr",
      useDocOrientationClassify: parsed.useDocOrientationClassify,
      useDocUnwarping: parsed.useDocUnwarping,
      useChartRecognition: parsed.useChartRecognition,
    };
  }
  return commonRequest;
}

export function formatParseResult(
  result: ParsedDocument,
  format: ParseOutputFormat,
  options: FormatParseResultOptions = {},
): string {
  if (format === "json") {
    return `${JSON.stringify(toSerializableResult(result, options.imageOutputDir), null, 2)}\n`;
  }

  let content = format === "markdown" ? result.markdown : result.text;

  if (!content) {
    throw new Error(`parser returned no ${format} content`);
  }

  if (
    format === "markdown" &&
    options.outputPath &&
    options.imageOutputDir &&
    result.images
  ) {
    content = rewriteMarkdownImagePaths(
      content,
      result.images,
      options.outputPath,
      options.imageOutputDir,
    );
  }

  return content.endsWith("\n") ? content : `${content}\n`;
}

function toSerializableResult(
  result: ParsedDocument,
  imageOutputDir: string | undefined,
): Omit<ParsedDocument, "images"> & {
  images?: Array<Omit<ParsedImageAsset, "image"> & { outputPath?: string }>;
} {
  const { images, ...document } = result;

  return {
    ...document,
    ...(images
      ? {
          images: images.map(({ image: _image, ...metadata }) => ({
            ...metadata,
            ...(imageOutputDir
              ? { outputPath: join(imageOutputDir, metadata.filename) }
              : {}),
          })),
        }
      : {}),
  };
}

function rewriteMarkdownImagePaths(
  markdown: string,
  images: readonly ParsedImageAsset[],
  outputPath: string,
  imageOutputDir: string,
): string {
  const filenames = new Set(images.map((image) => image.filename));
  const directory = relative(dirname(outputPath), imageOutputDir) || ".";

  return rewriteMarkdownImageReferences(markdown, (destination) => {
    const filename = readMarkdownFilename(destination);
    if (!filename || !filenames.has(filename)) {
      return undefined;
    }

    const localPath = join(directory, filename).replaceAll("\\", "/");
    return {
      destination: localPath,
      angleBracket: /\s/.test(localPath),
    };
  });
}

function readMarkdownFilename(value: string): string | undefined {
  try {
    const url = new URL(value);
    return basename(decodeURIComponent(url.pathname));
  } catch {
    const clean = value.replace(/[?#].*$/, "");
    try {
      return basename(decodeURIComponent(clean));
    } catch {
      return basename(clean);
    }
  }
}

async function validateOutputTargets(
  outputPath: string | undefined,
  imageOutputDir: string | undefined,
  overwrite: boolean,
): Promise<void> {
  if (
    outputPath &&
    imageOutputDir &&
    (imageOutputDir === outputPath ||
      imageOutputDir.startsWith(outputPath + sep))
  ) {
    throw new CliUsageError(
      "--images cannot be the output file or a directory beneath it",
    );
  }
  const output = outputPath ? await readPathMetadata(outputPath) : undefined;
  if (output?.isDirectory())
    throw new Error(`parse output target is a directory: ${outputPath}`);
  if (!overwrite && output) {
    throw new Error(`parse output file already exists: ${outputPath}`);
  }

  if (!imageOutputDir) {
    return;
  }

  const metadata = await readPathMetadata(imageOutputDir);

  if (metadata && !metadata.isDirectory()) {
    throw new Error(
      `parse image output must be a directory: ${imageOutputDir}`,
    );
  }

  if (metadata && !overwrite) {
    throw new Error(
      `parse image output directory already exists: ${imageOutputDir}`,
    );
  }
}

export async function writeParseOutput(
  outputPath: string,
  output: string,
  imageOutputDir: string | undefined,
  images: readonly ParsedImageAsset[],
  overwrite: boolean,
): Promise<void> {
  const files: StagedFile[] = [];
  let createdImageDir = false;
  async function stage(path: string, contents: string | Uint8Array) {
    const temporaryPath = join(dirname(path), `.${randomUUID()}.blip-parse`);
    files.push({ temporaryPath, outputPath: path });
    await writeFile(temporaryPath, contents, { flag: "wx" });
  }
  try {
    if (imageOutputDir && images.length) {
      const names = new Set<string>();
      await mkdir(dirname(imageOutputDir), { recursive: true });
      try {
        await mkdir(imageOutputDir);
        createdImageDir = true;
      } catch (error) {
        if (
          !overwrite ||
          !isFileExistsError(error) ||
          !(await readPathMetadata(imageOutputDir))?.isDirectory()
        )
          throw error;
      }
      for (const asset of images) {
        validateImageFilename(asset.filename);
        const path = join(imageOutputDir, asset.filename);
        if (names.has(path) || path === outputPath)
          throw new Error(`duplicate parse output: ${path}`);
        names.add(path);
        await stage(path, new Uint8Array(await asset.image.arrayBuffer()));
      }
    }
    await mkdir(dirname(outputPath), { recursive: true });
    await stage(outputPath, output);
    await commitStagedFiles(files, overwrite, "parse");
    createdImageDir = false;
  } finally {
    await Promise.all(
      files.map(({ temporaryPath }) => rm(temporaryPath, { force: true })),
    );
    if (createdImageDir && imageOutputDir)
      await rmdir(imageOutputDir).catch((error) => {
        if (error.code !== "ENOTEMPTY" && error.code !== "ENOENT") throw error;
      });
  }
}

function validateImageFilename(filename: string): void {
  if (
    filename !== basename(filename) ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/.test(filename)
  ) {
    throw new Error("parser returned an unsafe image filename");
  }
}
