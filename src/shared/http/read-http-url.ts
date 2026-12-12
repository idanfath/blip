export function readHttpUrl(value: string): URL | undefined {
  const url = URL.parse(value);
  return url && isHttpUrl(url) ? url : undefined;
}

export function readHttpUrlWithoutCredentials(
  value: unknown,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const url = URL.parse(value);
  return url && isHttpUrlWithoutCredentials(url) ? url.toString() : undefined;
}

export function isHttpUrlWithoutCredentials(url: URL): boolean {
  return (
    isHttpUrl(url) &&
    url.hostname !== "" &&
    url.username === "" &&
    url.password === ""
  );
}

function isHttpUrl(url: URL): boolean {
  return url.protocol === "http:" || url.protocol === "https:";
}
