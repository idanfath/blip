import type { BtchPlatform } from "../types.ts";

export function detectBtchPlatform(value: string): BtchPlatform | undefined {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }

  if (!url.hostname || !["http:", "https:"].includes(url.protocol)) {
    return undefined;
  }

  const host = normalizeHost(url.hostname);
  const segments = url.pathname.split("/").filter(Boolean);

  if (isThreadsHost(host)) {
    const postIndex = segments.findIndex(
      (segment) => segment.toLowerCase() === "post",
    );
    const isPost = postIndex >= 0 && Boolean(segments[postIndex + 1]);
    const isShortLink =
      segments[0]?.toLowerCase() === "t" && Boolean(segments[1]);
    const isShareLink = segments[0]?.toLowerCase() === "share";
    return isPost || isShortLink || isShareLink ? "threads" : undefined;
  }

  if (isHost(host, "xhslink.com")) {
    return segments.length > 0 ? "xiaohongshu" : undefined;
  }

  if (isHost(host, "xiaohongshu.com")) {
    const first = segments[0]?.toLowerCase();
    const second = segments[1]?.toLowerCase();
    const hasPost =
      (first === "explore" && Boolean(segments[1])) ||
      (first === "discovery" && second === "item" && Boolean(segments[2]));
    return hasPost ? "xiaohongshu" : undefined;
  }

  if (host === "open.spotify.com") {
    const trackIndex = segments[0]?.toLowerCase().startsWith("intl-") ? 1 : 0;
    return segments[trackIndex]?.toLowerCase() === "track" &&
      segments[trackIndex + 1]
      ? "spotify"
      : undefined;
  }

  return undefined;
}

export function isThreadsPostUrl(url: URL): boolean {
  if (!isThreadsHost(url.hostname)) {
    return false;
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const postIndex = segments.findIndex(
    (segment) => segment.toLowerCase() === "post",
  );
  return postIndex >= 1 && Boolean(segments[postIndex + 1]);
}

export function isThreadsResolvableUrl(url: URL): boolean {
  if (!isThreadsHost(url.hostname)) {
    return false;
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const first = segments[0]?.toLowerCase();
  return (first === "t" && Boolean(segments[1])) || first === "share";
}

export function threadsPostId(url: URL): string | undefined {
  const segments = url.pathname.split("/").filter(Boolean);
  const postIndex = segments.findIndex(
    (segment) => segment.toLowerCase() === "post",
  );
  if (postIndex >= 0) {
    return segments[postIndex + 1];
  }
  return segments[0]?.toLowerCase() === "t" ? segments[1] : undefined;
}

export function readNetworkUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      url.hostname &&
      !url.username &&
      !url.password &&
      !isLocalHost(url.hostname)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("BTCH base URL must be a valid HTTP or HTTPS URL");
  }

  if (!url.hostname || !["http:", "https:"].includes(url.protocol)) {
    throw new TypeError("BTCH base URL must be a valid HTTP or HTTPS URL");
  }

  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function normalizeHost(value: string): string {
  return value.toLowerCase().replace(/^www\./, "");
}

function isLocalHost(value: string): boolean {
  const host = value.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1"
  ) {
    return true;
  }

  const octets = host.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet))) {
    return false;
  }

  const [first, second] = octets as [number, number, number, number];
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

export function isThreadsHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return isHost(normalized, "threads.com") || isHost(normalized, "threads.net");
}

function isHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}
