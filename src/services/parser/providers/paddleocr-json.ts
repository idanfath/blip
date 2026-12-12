const apiCodeMessages = new Map<number, string>([
  [401, "PaddleOCR authentication failed: invalid access token"],
  [500, "PaddleOCR service encountered an internal error"],
  [10001, "PaddleOCR rejected an empty file"],
  [10002, "PaddleOCR rejected an unrecognized file URL"],
  [10003, "PaddleOCR rejected the file because it exceeds the size limit"],
  [10004, "PaddleOCR does not support this file format"],
  [10005, "PaddleOCR could not parse the file content"],
  [
    10006,
    "PaddleOCR rejected the file because its page count exceeds the limit",
  ],
  [10007, "PaddleOCR rejected the model parameter"],
  [10008, "PaddleOCR rejected invalid request parameters"],
  [10009, "PaddleOCR batch task limit exceeded"],
  [10010, "PaddleOCR job submission queue is full; try again later"],
  [11001, "PaddleOCR parse job was not found"],
  [11002, "PaddleOCR parse job has expired"],
  [11003, "PaddleOCR parse job failed"],
  [12001, "PaddleOCR daily page quota was exceeded"],
  [12002, "PaddleOCR rate limit was exceeded; try again later"],
]);

const httpStatusMessages = new Map<number, string>([
  [401, "PaddleOCR authentication failed: invalid access token"],
  [403, "PaddleOCR authentication failed: forbidden or invalid token"],
  [413, "PaddleOCR rejected the request because the payload is too large"],
  [422, "PaddleOCR rejected invalid request parameters"],
  [429, "PaddleOCR rate limit or daily page quota was exceeded"],
  [500, "PaddleOCR service encountered an internal error"],
  [503, "PaddleOCR service is temporarily unavailable; try again later"],
  [504, "PaddleOCR gateway timed out; try again later"],
]);

export function parseControlPlaneJson(
  response: Response,
  bytes: Uint8Array,
  operation: string,
): Record<string, unknown> {
  const { payload, validJson } = tryParseJson(bytes);

  if (
    validJson &&
    isRecord(payload) &&
    typeof payload.code === "number" &&
    Number.isSafeInteger(payload.code) &&
    payload.code !== 0
  ) {
    throw new Error(
      apiCodeMessages.get(payload.code) ??
        `PaddleOCR ${operation} failed (code ${payload.code})`,
    );
  }

  if (!response.ok) {
    throw new Error(
      httpStatusMessages.get(response.status) ??
        `PaddleOCR ${operation} failed with status ${response.status}`,
    );
  }

  if (!validJson) {
    throw new Error(`PaddleOCR ${operation} returned invalid JSON`);
  }

  if (!isRecord(payload) || ("code" in payload && payload.code !== 0)) {
    throw new Error(`PaddleOCR ${operation} returned an invalid response`);
  }

  return payload;
}

export function readSafeJobId(data: Record<string, unknown>): string {
  const raw = data.jobId;

  if (typeof raw !== "string") {
    throw new Error("PaddleOCR job submission returned an invalid job ID");
  }

  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed !== raw ||
    trimmed === "." ||
    trimmed === ".." ||
    /\s/.test(trimmed) ||
    /[\\/?#]/.test(trimmed)
  ) {
    throw new Error("PaddleOCR job submission returned an invalid job ID");
  }

  return trimmed;
}

export function readRequiredRecord(
  value: Record<string, unknown>,
  key: string,
  label: string,
): Record<string, unknown> {
  const candidate = value[key];

  if (!isRecord(candidate)) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate;
}

export function readRequiredString(
  value: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const candidate = value[key];

  if (typeof candidate !== "string" || !candidate.trim()) {
    throw new Error(`${label} returned an invalid response`);
  }

  return candidate.trim();
}

function tryParseJson(bytes: Uint8Array): {
  payload: unknown;
  validJson: boolean;
} {
  if (bytes.byteLength === 0) {
    return { payload: undefined, validJson: false };
  }

  try {
    return {
      payload: JSON.parse(new TextDecoder().decode(bytes)),
      validJson: true,
    };
  } catch {
    return { payload: undefined, validJson: false };
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
