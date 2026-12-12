import { isIP } from "node:net";

export function isTikTokPostUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return false;
    }

    const host = normalizeHost(url.hostname);
    const segments = url.pathname.split("/").filter(Boolean);

    if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
      return segments.length > 0;
    }

    if (host !== "tiktok.com" && !host.endsWith(".tiktok.com")) {
      return false;
    }

    if (segments[0]?.toLowerCase() === "t") {
      return Boolean(segments[1]);
    }

    return (
      Boolean(segments[0]?.startsWith("@")) &&
      /^@[A-Za-z0-9._-]+$/.test(segments[0] ?? "") &&
      ["video", "photo", "story"].includes(segments[1]?.toLowerCase() ?? "") &&
      /^\d+$/.test(segments[2] ?? "")
    );
  } catch {
    return false;
  }
}

export function normalizeTikTokPostUrl(value: string): string {
  const normalized = value.trim();
  if (!isTikTokPostUrl(normalized)) {
    throw new TypeError(
      "TikWM supports public TikTok video, photo, story, and short-link URLs",
    );
  }
  return new URL(normalized).toString();
}

export function readRemoteUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/\.+$/, "");
    return url.protocol === "https:" &&
      hostname &&
      !url.username &&
      !url.password &&
      !isLocalHost(hostname)
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function isLocalHost(value: string): boolean {
  const host = value
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::" ||
    host === "::1"
  ) {
    return true;
  }

  if (isIP(host) === 6) {
    const first = Number.parseInt(host.split(":", 1)[0] ?? "", 16);
    return (
      host.startsWith("::ffff:") ||
      (Number.isInteger(first) &&
        ((first >= 0xfc00 && first <= 0xfdff) ||
          (first >= 0xfe80 && first <= 0xfebf)))
    );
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

export function normalizeBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new TypeError("TikWM base URL must be a valid HTTP or HTTPS URL");
  }
  if (
    !url.hostname ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new TypeError("TikWM base URL must be a valid HTTP or HTTPS URL");
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function normalizeHost(value: string): string {
  return value.toLowerCase().replace(/^www\./, "");
}
