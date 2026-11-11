import { createBlip } from "@src/bootstrap.ts";
import { lstat } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import {
  isFileExistsError,
  writeOutputFile,
} from "@src/shared/files/write-output-file.ts";
import {
  llamaParseTiers,
  parserProviders,
  type LlamaParseTier,
  type ParseDocumentRequest,
  type ParsedDocument,
  type ParsedImageAsset,
  type ParserProvider,
} from "@src/services/parser/index.ts";
import { rewriteMarkdownImageReferences } from "@src/services/parser/validation.ts";

import { CliUsageError } from "../errors.ts";

export const parseOutputFormats = ["markdown", "text", "json"] as const;
export type ParseOutputFormat = (typeof parseOutputFormats)[number];

export type ParsedParseCommand = {
  inputPath: string;
  provider?: ParserProvider;
  format: ParseOutputFormat;
  pages?: string;
  tier?: LlamaParseTier;
  version?: string;
  prompt?: string;
  useDocOrientationClassify?: boolean;
  useDocUnwarping?: boolean;
  useChartRecognition?: boolean;
  outputPath?: string;
  imageOutputDir?: string;
  overwrite: boolean;
};

type FormatParseResultOptions = {
  outputPath?: string;
  imageOutputDir?: string;
};

export async function runParse(args: readonly string[]): Promise<number> {
  const parsed = parseParseCommand(args);
  const outputPath = parsed.outputPath
    ? validateOutputPath(parsed.outputPath, parsed.format)
    : undefined;
  const imageOutputDir = parsed.imageOutputDir
    ? validateImageOutputDir(parsed.imageOutputDir)
    : undefined;

  await validateOutputTargets(outputPath, imageOutputDir, parsed.overwrite);

  const commonRequest = {
    inputPath: parsed.inputPath,
    pages: parsed.pages,
    extractImages: imageOutputDir !== undefined,
  };
  let request: ParseDocumentRequest;

  if (parsed.provider === "llamaparse") {
    request = {
      ...commonRequest,
      provider: "llamaparse",
      tier: parsed.tier,
      version: parsed.version,
      prompt: parsed.prompt,
    };
  } else if (parsed.provider === "markitdown") {
    request = { ...commonRequest, provider: "markitdown" };
  } else if (parsed.provider === "paddleocr") {
    request = {
      ...commonRequest,
      provider: "paddleocr",
      useDocOrientationClassify: parsed.useDocOrientationClassify,
      useDocUnwarping: parsed.useDocUnwarping,
      useChartRecognition: parsed.useChartRecognition,
    };
  } else {
    request = commonRequest;
  }
  const result = await createBlip().parser.parse(request);
  const output = formatParseResult(result, parsed.format, {
    outputPath,
    imageOutputDir,
  });

  if (!outputPath) {
    process.stdout.write(output);
    return 0;
  }

  if (imageOutputDir) {
    await writeParsedImages(
      result.images ?? [],
      imageOutputDir,
      parsed.overwrite,
    );
  }

  try {
    await writeOutputFile(outputPath, output, { overwrite: parsed.overwrite });
  } catch (error) {
    if (isFileExistsError(error)) {
      throw new Error(`parse output file already exists: ${outputPath}`);
    }
    throw error;
  }

  process.stdout.write(`${outputPath}\n`);
  return 0;
}

export function parseParseCommand(args: readonly string[]): ParsedParseCommand {
  const inputPath = args[0];

  if (!inputPath || inputPath.startsWith("-")) {
    throw new CliUsageError("parse requires an input file");
  }

  let provider: ParserProvider | undefined;
  let format: ParseOutputFormat = "markdown";
  let pages: string | undefined;
  let tier: LlamaParseTier | undefined;
  let version: string | undefined;
  let prompt: string | undefined;
  let useDocOrientationClassify: boolean | undefined;
  let useDocUnwarping: boolean | undefined;
  let useChartRecognition: boolean | undefined;
  let outputPath: string | undefined;
  let imageOutputDir: string | undefined;
  let overwrite = false;

  for (let index = 1; index < args.length; index += 1) {
    const option = args[index];

    if (option === "--provider") {
      provider = readProvider(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--format") {
      format = readFormat(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--pages") {
      pages = readNonEmptyOption(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--tier") {
      tier = readTier(readOptionValue(args, ++index, option));
      continue;
    }

    if (option === "--version") {
      version = readNonEmptyOption(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--prompt") {
      prompt = readNonEmptyOption(
        readOptionValue(args, ++index, option),
        option,
      );
      continue;
    }

    if (option === "--out") {
      outputPath = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--images") {
      imageOutputDir = readOptionValue(args, ++index, option);
      continue;
    }

    if (option === "--force") {
      overwrite = true;
      continue;
    }

    if (option === "--orientation-classify") {
      useDocOrientationClassify = true;
      continue;
    }

    if (option === "--unwarp") {
      useDocUnwarping = true;
      continue;
    }

    if (option === "--chart-recognition") {
      useChartRecognition = true;
      continue;
    }

    throw new CliUsageError(`unknown parse option: ${option}`);
  }

  if (overwrite && !outputPath) {
    throw new CliUsageError("--force requires --out");
  }

  if (imageOutputDir !== undefined && !outputPath) {
    throw new CliUsageError("--images requires --out");
  }

  if (imageOutputDir !== undefined && format === "text") {
    throw new CliUsageError("--images requires markdown or json output");
  }

  if (
    (tier !== undefined || version !== undefined || prompt !== undefined) &&
    provider !== "llamaparse"
  ) {
    throw new CliUsageError(
      "--tier, --version, and --prompt require --provider llamaparse",
    );
  }

  if (
    (useDocOrientationClassify !== undefined ||
      useDocUnwarping !== undefined ||
      useChartRecognition !== undefined) &&
    provider !== "paddleocr"
  ) {
    throw new CliUsageError(
      "--orientation-classify, --unwarp, and --chart-recognition require --provider paddleocr",
    );
  }

  if (
    provider === "markitdown" &&
    (pages !== undefined || imageOutputDir !== undefined)
  ) {
    throw new CliUsageError("MarkItDown does not support --pages or --images");
  }

  if (prompt && tier === "fast") {
    throw new CliUsageError("--prompt requires a non-fast --tier");
  }

  if (tier === "fast" && format === "markdown") {
    throw new CliUsageError("--tier fast requires text or json output");
  }

  if (imageOutputDir !== undefined && tier === "fast") {
    throw new CliUsageError("--images requires a non-fast --tier");
  }

  if (outputPath) {
    validateOutputPath(outputPath, format);
  }

  if (imageOutputDir !== undefined) {
    validateImageOutputDir(imageOutputDir);
  }

  return {
    inputPath,
    provider,
    format,
    pages,
    tier,
    version,
    prompt,
    useDocOrientationClassify,
    useDocUnwarping,
    useChartRecognition,
    outputPath,
    imageOutputDir,
    overwrite,
  };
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
  if (!overwrite && outputPath && (await pathExists(outputPath))) {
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

async function writeParsedImages(
  images: readonly ParsedImageAsset[],
  imageOutputDir: string,
  overwrite: boolean,
): Promise<void> {
  for (const asset of images) {
    validateImageFilename(asset.filename);
    const imagePath = join(imageOutputDir, asset.filename);

    try {
      await writeOutputFile(
        imagePath,
        new Uint8Array(await asset.image.arrayBuffer()),
        { overwrite },
      );
    } catch (error) {
      if (isFileExistsError(error)) {
        throw new Error(`parse image file already exists: ${imagePath}`);
      }
      throw error;
    }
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

function validateImageOutputDir(value: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new CliUsageError("--images must not be empty");
  }

  return resolve(normalized);
}

async function pathExists(path: string): Promise<boolean> {
  return (await readPathMetadata(path)) !== undefined;
}

async function readPathMetadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function readProvider(value: string): ParserProvider {
  if (!(parserProviders as readonly string[]).includes(value)) {
    throw new CliUsageError(`unknown parser provider: ${value}`);
  }

  return value as ParserProvider;
}

function readFormat(value: string): ParseOutputFormat {
  if (!(parseOutputFormats as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--format must be one of: ${parseOutputFormats.join(", ")}`,
    );
  }

  return value as ParseOutputFormat;
}

function readTier(value: string): LlamaParseTier {
  if (!(llamaParseTiers as readonly string[]).includes(value)) {
    throw new CliUsageError(
      `--tier must be one of: ${llamaParseTiers.join(", ")}`,
    );
  }

  return value as LlamaParseTier;
}

function readNonEmptyOption(value: string, option: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new CliUsageError(`${option} must not be empty`);
  }

  return normalized;
}

function readOptionValue(
  args: readonly string[],
  index: number,
  option: string,
): string {
  const value = args[index];

  if (value === undefined || value.startsWith("--")) {
    throw new CliUsageError(`${option} requires a value`);
  }

  return value;
}

function validateOutputPath(value: string, format: ParseOutputFormat): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new CliUsageError("--out must not be empty");
  }

  const expectedExtension = {
    markdown: ".md",
    text: ".txt",
    json: ".json",
  } satisfies Record<ParseOutputFormat, string>;
  const extension = extname(normalized).toLowerCase();

  if (extension !== expectedExtension[format]) {
    throw new CliUsageError(
      `--out must use ${expectedExtension[format]} for ${format} output`,
    );
  }

  return resolve(normalized);
}
