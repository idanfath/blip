import { readHttpUrl } from "@src/shared/http/read-http-url.ts";
import { trimNonEmptyString } from "@src/shared/strings/read-non-empty-string.ts";

export function readArticleUrl(value: unknown): string | undefined {
  return typeof value === "string"
    ? readHttpUrl(value.trim())?.toString()
    : undefined;
}

export function readStringArray(values: unknown): string[] {
  return Array.isArray(values)
    ? values.map(trimNonEmptyString).filter((value) => value !== undefined)
    : [];
}

export function parsePublishedDate(
  value: string | undefined,
): string | undefined {
  if (!value) {
    return undefined;
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp)
    ? undefined
    : new Date(timestamp).toISOString();
}

export function hostnameSourceName(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}
