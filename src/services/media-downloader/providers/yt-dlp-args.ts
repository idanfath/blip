import { metadataPrefix, outputPathPrefix } from "./yt-dlp-output.ts";

type MetadataOptions = {
  url: string;
  cookiePath?: string;
  includeComments: boolean;
  commentLimit: number;
};

export function buildDownloadArgs({
  url,
  cookiePath,
  includeComments,
  commentLimit,
  outputTemplate,
  outputDir,
  maxResolution,
  writeMetadata,
}: MetadataOptions & {
  outputTemplate?: string;
  outputDir: string;
  maxResolution: number;
  writeMetadata?: boolean;
}): string[] {
  const args = [
    "--ignore-config",
    "--no-playlist",
    "--format-sort",
    `res:${maxResolution}`,
    "--paths",
    outputDir,
  ];

  if (cookiePath) {
    args.push("--cookies", cookiePath);
  }

  if (outputTemplate) {
    args.push("--output", outputTemplate);
  }

  if (writeMetadata) {
    args.push("--write-info-json", "--no-write-playlist-metafiles");
    addCommentArgs(args, includeComments, commentLimit);
    args.push("--print", `video:${metadataPrefix}%()j`);
  }

  args.push(
    "--print",
    `after_move:${outputPathPrefix}%(filepath)s`,
    "--no-simulate",
    "--",
    url,
  );

  return args;
}

export function buildMetadataArgs({
  url,
  cookiePath,
  includeComments,
  commentLimit,
}: MetadataOptions): string[] {
  const args = ["--ignore-config", "--no-playlist"];

  if (cookiePath) {
    args.push("--cookies", cookiePath);
  }

  addCommentArgs(args, includeComments, commentLimit);
  args.push("--dump-single-json", "--", url);

  return args;
}

function addCommentArgs(
  args: string[],
  includeComments: boolean,
  commentLimit: number,
): void {
  if (!includeComments) {
    return;
  }

  args.push(
    "--write-comments",
    "--extractor-args",
    `youtube:max_comments=${commentLimit}`,
  );
}
