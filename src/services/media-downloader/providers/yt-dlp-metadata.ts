import {
  defaultYtDlpMetadataFields,
  ytDlpMetadataFields,
  type YtDlpComment,
  type YtDlpFormat,
  type YtDlpMetadata,
  type YtDlpMetadataField,
} from "../types.ts";

export function resolveMetadataFields(
  requested: readonly YtDlpMetadataField[] | undefined,
  includeComments: boolean,
): YtDlpMetadataField[] {
  const fields = requested
    ? [...new Set(requested)]
    : [...defaultYtDlpMetadataFields];

  if (fields.length === 0) {
    throw new TypeError("at least one metadata field is required");
  }

  for (const field of fields) {
    if (!ytDlpMetadataFields.includes(field)) {
      throw new TypeError(`unsupported metadata field: ${field}`);
    }
  }

  if (includeComments && !fields.includes("comments")) {
    fields.push("comments");
  }

  return fields;
}

export function selectMetadata(
  raw: Record<string, unknown>,
  fields: readonly YtDlpMetadataField[],
  commentLimit: number,
): YtDlpMetadata {
  const metadata: YtDlpMetadata = {};

  for (const field of fields) {
    switch (field) {
      case "id":
        assignString(metadata, "id", raw.id);
        break;
      case "title":
        assignString(metadata, "title", raw.title);
        break;
      case "description":
        assignString(metadata, "description", raw.description);
        break;
      case "uploader":
        assignString(metadata, "uploader", raw.uploader);
        break;
      case "channel":
        assignString(metadata, "channel", raw.channel);
        break;
      case "durationSeconds":
        assignNumber(metadata, "durationSeconds", raw.duration);
        break;
      case "viewCount":
        assignNumber(metadata, "viewCount", raw.view_count);
        break;
      case "likeCount":
        assignNumber(metadata, "likeCount", raw.like_count);
        break;
      case "commentCount":
        assignNumber(metadata, "commentCount", raw.comment_count);
        break;
      case "thumbnail":
        assignString(metadata, "thumbnail", raw.thumbnail);
        break;
      case "webpageUrl":
        assignString(metadata, "webpageUrl", raw.webpage_url);
        break;
      case "uploadDate":
        assignString(metadata, "uploadDate", raw.upload_date);
        break;
      case "timestamp":
        assignNumber(metadata, "timestamp", raw.timestamp);
        break;
      case "availability":
        assignString(metadata, "availability", raw.availability);
        break;
      case "isLive":
        assignBoolean(metadata, "isLive", raw.is_live);
        break;
      case "tags":
        assignStringArray(metadata, "tags", raw.tags);
        break;
      case "categories":
        assignStringArray(metadata, "categories", raw.categories);
        break;
      case "formats":
        metadata.formats = mapFormats(raw.formats);
        break;
      case "comments":
        metadata.comments = mapComments(raw.comments, commentLimit);
        break;
    }
  }

  return metadata;
}

function mapFormats(value: unknown): YtDlpFormat[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isRecord).map((raw) => {
    const format: YtDlpFormat = {};
    assignString(format, "id", raw.format_id);
    assignString(format, "extension", raw.ext);
    assignString(format, "resolution", raw.resolution);
    assignNumber(format, "width", raw.width);
    assignNumber(format, "height", raw.height);
    assignNumber(format, "fps", raw.fps);
    assignString(format, "videoCodec", raw.vcodec);
    assignString(format, "audioCodec", raw.acodec);
    assignString(format, "protocol", raw.protocol);
    assignNumber(format, "fileSize", raw.filesize ?? raw.filesize_approx);
    return format;
  });
}

function mapComments(value: unknown, limit: number): YtDlpComment[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isRecord)
    .slice(0, limit)
    .map((raw) => {
      const comment: YtDlpComment = {};
      assignString(comment, "id", raw.id);
      assignString(comment, "text", raw.text);
      assignString(comment, "author", raw.author);
      assignString(comment, "authorId", raw.author_id);
      assignNumber(comment, "timestamp", raw.timestamp);
      assignNumber(comment, "likeCount", raw.like_count);
      assignString(comment, "parent", raw.parent);
      return comment;
    });
}

function assignString<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "string") {
    target[key] = value as T[K];
  }
}

function assignNumber<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    target[key] = value as T[K];
  }
}

function assignBoolean<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "boolean") {
    target[key] = value as T[K];
  }
}

function assignStringArray<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (Array.isArray(value)) {
    target[key] = value.filter(
      (item): item is string => typeof item === "string",
    ) as T[K];
  }
}

export function metadataFileStem(value: unknown, fallback: string): string {
  const raw =
    typeof value === "string" || typeof value === "number"
      ? String(value).trim()
      : "";
  const normalized = raw
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+|\.+$/g, "");

  return normalized || fallback;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
