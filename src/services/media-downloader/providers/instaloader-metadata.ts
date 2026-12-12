import { InstaloaderOutputError } from "../errors.ts";
import {
  defaultInstaloaderMetadataFields,
  instaloaderMetadataFields,
  type InstaloaderLocation,
  type InstaloaderMediaItem,
  type InstaloaderMetadata,
  type InstaloaderMetadataField,
} from "../types.ts";

export function parseMetadataJson(value: string): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new InstaloaderOutputError(
      "instaloader returned invalid metadata JSON",
    );
  }

  if (!isRecord(parsed)) {
    throw new InstaloaderOutputError(
      "instaloader returned unsupported metadata JSON",
    );
  }

  const node = parsed.node;
  return isRecord(node) ? node : parsed;
}

export function resolveMetadataFields(
  requested: readonly InstaloaderMetadataField[] | undefined,
): InstaloaderMetadataField[] {
  const fields = requested
    ? [...new Set(requested)]
    : [...defaultInstaloaderMetadataFields];

  if (fields.length === 0) {
    throw new TypeError("at least one metadata field is required");
  }

  for (const field of fields) {
    if (!instaloaderMetadataFields.includes(field)) {
      throw new TypeError(`unsupported metadata field: ${field}`);
    }
  }

  return fields;
}

export function selectMetadata(
  raw: Record<string, unknown>,
  fields: readonly InstaloaderMetadataField[],
): InstaloaderMetadata {
  const metadata: InstaloaderMetadata = {};
  const caption = readCaption(raw);
  const media = mapMedia(raw);

  for (const field of fields) {
    switch (field) {
      case "shortcode":
        assignString(metadata, "shortcode", raw.shortcode);
        break;
      case "mediaId":
        assignStringLike(metadata, "mediaId", raw.id);
        break;
      case "caption":
        assignString(metadata, "caption", caption);
        break;
      case "title":
        assignString(metadata, "title", raw.title);
        break;
      case "ownerUsername":
        assignString(
          metadata,
          "ownerUsername",
          readNested(raw, "owner", "username"),
        );
        break;
      case "ownerId":
        assignStringLike(metadata, "ownerId", readNested(raw, "owner", "id"));
        break;
      case "takenAt":
        assignNumber(metadata, "takenAt", raw.taken_at_timestamp);
        break;
      case "likeCount":
        assignNumber(
          metadata,
          "likeCount",
          readCount(raw.edge_media_preview_like) ??
            readCount(raw.edge_liked_by),
        );
        break;
      case "commentCount":
        assignNumber(
          metadata,
          "commentCount",
          readCount(raw.edge_media_to_parent_comment) ??
            readCount(raw.edge_media_to_comment),
        );
        break;
      case "type":
        assignString(metadata, "type", raw.__typename);
        break;
      case "isVideo":
        assignBoolean(metadata, "isVideo", raw.is_video);
        break;
      case "mediaCount":
        metadata.mediaCount = media.length;
        break;
      case "thumbnail":
        assignString(metadata, "thumbnail", raw.display_url);
        break;
      case "videoUrl":
        assignString(metadata, "videoUrl", raw.video_url);
        break;
      case "videoViewCount":
        assignNumber(
          metadata,
          "videoViewCount",
          raw.video_view_count ?? raw.video_play_count,
        );
        break;
      case "videoDuration":
        assignNumber(metadata, "videoDuration", raw.video_duration);
        break;
      case "hashtags":
        metadata.hashtags = extractMatches(caption, /#([\p{L}\p{N}_]+)/gu);
        break;
      case "mentions":
        metadata.mentions = extractMatches(caption, /@([A-Za-z0-9._]+)/g);
        break;
      case "taggedUsers":
        metadata.taggedUsers = readTaggedUsers(raw);
        break;
      case "location": {
        const location = mapLocation(raw.location);
        if (location) {
          metadata.location = location;
        }
        break;
      }
      case "media":
        metadata.media = media;
        break;
    }
  }

  return metadata;
}

function mapMedia(raw: Record<string, unknown>): InstaloaderMediaItem[] {
  const sidecar = raw.edge_sidecar_to_children;
  const edges =
    isRecord(sidecar) && Array.isArray(sidecar.edges)
      ? sidecar.edges
      : undefined;
  const nodes = edges
    ? edges
        .map((edge) =>
          isRecord(edge) && isRecord(edge.node) ? edge.node : undefined,
        )
        .filter((node): node is Record<string, unknown> => Boolean(node))
    : [raw];

  return nodes.map((node, index) => {
    const item: InstaloaderMediaItem = { index: index + 1 };
    assignString(item, "type", node.__typename);
    assignBoolean(item, "isVideo", node.is_video);
    assignString(item, "thumbnail", node.display_url);
    assignString(item, "videoUrl", node.video_url);
    return item;
  });
}

function mapLocation(value: unknown): InstaloaderLocation | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const location: InstaloaderLocation = {};
  assignStringLike(location, "id", value.id);
  assignString(location, "name", value.name);
  assignString(location, "slug", value.slug);
  return Object.keys(location).length > 0 ? location : undefined;
}

function readCaption(raw: Record<string, unknown>): string | undefined {
  if (typeof raw.caption === "string") {
    return raw.caption;
  }

  const container = raw.edge_media_to_caption;
  if (!isRecord(container) || !Array.isArray(container.edges)) {
    return undefined;
  }

  const first = container.edges[0];
  if (!isRecord(first) || !isRecord(first.node)) {
    return undefined;
  }

  return typeof first.node.text === "string" ? first.node.text : undefined;
}

function readTaggedUsers(raw: Record<string, unknown>): string[] {
  const container = raw.edge_media_to_tagged_user;
  if (!isRecord(container) || !Array.isArray(container.edges)) {
    return [];
  }

  return container.edges.flatMap((edge) => {
    if (!isRecord(edge) || !isRecord(edge.node) || !isRecord(edge.node.user)) {
      return [];
    }

    return typeof edge.node.user.username === "string"
      ? [edge.node.user.username]
      : [];
  });
}

function extractMatches(value: string | undefined, pattern: RegExp): string[] {
  if (!value) {
    return [];
  }

  const matches = [...value.matchAll(pattern)]
    .map((match) => match[1])
    .filter((match): match is string => Boolean(match));

  return [...new Set(matches)];
}

function readCount(value: unknown): number | undefined {
  return isRecord(value) && typeof value.count === "number"
    ? value.count
    : undefined;
}

function readNested(
  value: Record<string, unknown>,
  parent: string,
  child: string,
): unknown {
  const nested = value[parent];
  return isRecord(nested) ? nested[child] : undefined;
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

function assignStringLike<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: unknown,
): void {
  if (typeof value === "string" || typeof value === "number") {
    target[key] = String(value) as T[K];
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
