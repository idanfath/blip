export function resolveSafeRedirectUrl(
  location: string,
  currentUrl: URL,
  label: string,
): URL {
  let next: URL;

  try {
    next = new URL(location, currentUrl);
  } catch {
    throw new Error(`${label} returned an invalid redirect URL`);
  }

  return assertSafeRemoteHttpsUrl(next.toString(), label);
}

export function assertSafeRemoteHttpsUrl(rawUrl: string, label: string): URL {
  const trimmed = rawUrl.trim();
  let url: URL;

  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`${label} is invalid`);
  }

  if (url.protocol !== "https:") {
    throw new Error(`${label} must use HTTPS`);
  }

  if (url.username || url.password) {
    throw new Error(`${label} must not include credentials`);
  }

  const host = url.hostname.toLowerCase().replace(/\.+$/, "");

  if (!host || isBlockedHostname(host)) {
    throw new Error(`${label} must target a public host`);
  }

  return url;
}

function isBlockedHostname(host: string): boolean {
  const unbracketed =
    host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

  if (
    unbracketed === "localhost" ||
    unbracketed.endsWith(".localhost") ||
    unbracketed.endsWith(".local") ||
    unbracketed.endsWith(".internal")
  ) {
    return true;
  }

  const ipv4 = parseIpv4(unbracketed);
  if (ipv4 !== undefined) {
    return isBlockedIpv4(ipv4);
  }

  if (unbracketed.includes(":")) {
    const ipv6 = parseIpv6(unbracketed);
    return ipv6 === undefined || isBlockedIpv6(ipv6);
  }

  return false;
}

function parseIpv4(host: string): [number, number, number, number] | undefined {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) {
    return undefined;
  }

  const rawOctets = match.slice(1);
  if (rawOctets.some((part) => part.length > 1 && part.startsWith("0"))) {
    return undefined;
  }

  const octets = rawOctets.map(Number) as [number, number, number, number];
  if (octets.some((octet) => octet < 0 || octet > 255)) {
    return undefined;
  }

  return octets;
}

function isBlockedIpv4([a, b]: [number, number, number, number]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function parseIpv6(host: string): number[] | undefined {
  const percentIndex = host.indexOf("%");
  if (percentIndex !== -1) {
    return undefined;
  }

  const doubleColonParts = host.split("::");
  if (doubleColonParts.length > 2) {
    return undefined;
  }

  const left = doubleColonParts[0] ? doubleColonParts[0].split(":") : [];
  const right = doubleColonParts[1] ? doubleColonParts[1].split(":") : [];

  const expandPart = (segments: string[], allowTrailingIpv4: boolean) => {
    const groups: number[] = [];

    for (const [index, segment] of segments.entries()) {
      if (
        allowTrailingIpv4 &&
        index === segments.length - 1 &&
        segment.includes(".")
      ) {
        const ipv4 = parseIpv4(segment);
        if (!ipv4) {
          return undefined;
        }
        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
        continue;
      }

      if (!/^[0-9a-f]{1,4}$/i.test(segment)) {
        return undefined;
      }

      groups.push(Number.parseInt(segment, 16));
    }

    return groups;
  };

  const hasCompression = doubleColonParts.length === 2;
  const leftGroups = expandPart(left, !hasCompression);
  const rightGroups = expandPart(right, hasCompression);

  if (!leftGroups || !rightGroups) {
    return undefined;
  }

  if (!hasCompression) {
    return leftGroups.length === 8 ? leftGroups : undefined;
  }

  const missingGroups = 8 - (leftGroups.length + rightGroups.length);
  if (missingGroups < 1) {
    return undefined;
  }

  return [
    ...leftGroups,
    ...new Array<number>(missingGroups).fill(0),
    ...rightGroups,
  ];
}

function isBlockedIpv6(groups: readonly number[]): boolean {
  const [h0, h1, h2, h3, h4, h5] = groups as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const allZeroPrefix =
    h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;

  if (allZeroPrefix && (h5 === 0 || h5 === 0xffff)) {
    return true;
  }

  if (h0 === 0x0064 && h1 === 0xff9b) {
    const isWellKnownNat64 = h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0;
    const isLocalNat64 = h2 === 0x0001;
    if (isWellKnownNat64 || isLocalNat64) {
      return true;
    }
  }

  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) {
    return true;
  }

  if (h0 === 0x2001 && h1 === 0x0db8) {
    return true;
  }

  return (
    (h0 & 0xfe00) === 0xfc00 ||
    (h0 & 0xffc0) === 0xfe80 ||
    (h0 & 0xffc0) === 0xfec0 ||
    (h0 & 0xff00) === 0xff00
  );
}

export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new TypeError("PaddleOCR base URL must not be empty");
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new TypeError("PaddleOCR base URL must be a valid HTTPS URL");
  }

  if (url.protocol !== "https:") {
    throw new TypeError("PaddleOCR base URL must use HTTPS");
  }

  if (!url.hostname) {
    throw new TypeError("PaddleOCR base URL must include a host");
  }

  if (url.username || url.password) {
    throw new TypeError("PaddleOCR base URL must not include credentials");
  }

  if (
    url.search ||
    url.hash ||
    trimmed.includes("?") ||
    trimmed.includes("#")
  ) {
    throw new TypeError(
      "PaddleOCR base URL must not include query parameters or a fragment",
    );
  }

  const pathname = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
  return `${url.origin}${pathname}`;
}
