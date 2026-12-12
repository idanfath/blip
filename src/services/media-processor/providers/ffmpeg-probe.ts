import type {
  InspectMediaResult,
  MediaConvertFormat,
  MediaStreamInfo,
} from "../types.ts";

const maxProbeStreams = 128;
const probeEntries = [
  "format=format_name,format_long_name,duration,bit_rate",
  "stream=index,codec_type,codec_name,profile,width,height,pix_fmt,avg_frame_rate,sample_rate,channels,channel_layout,duration,bit_rate",
  "stream_tags=language",
  "stream_disposition=attached_pic",
].join(":");

export function buildProbeArgs(inputPath: string): string[] {
  return [
    "-v",
    "error",
    "-of",
    "json",
    "-show_entries",
    probeEntries,
    "-i",
    inputPath,
  ];
}

export function parseProbeResult(
  value: string,
  inputPath: string,
  sizeBytes: number,
  durationMs: number,
): InspectMediaResult {
  let payload: unknown;

  try {
    payload = JSON.parse(value);
  } catch {
    throw new Error("ffprobe returned invalid JSON");
  }

  if (!isRecord(payload) || !isRecord(payload.format)) {
    throw new Error("ffprobe returned an invalid media response");
  }

  if (!Array.isArray(payload.streams) || payload.streams.length === 0) {
    throw new Error("ffprobe found no media streams");
  }

  if (payload.streams.length > maxProbeStreams) {
    throw new Error(`ffprobe returned more than ${maxProbeStreams} streams`);
  }

  const formatNames = readString(payload.format.format_name)
    ?.split(",")
    .map((format) => format.trim())
    .filter(Boolean);

  if (!formatNames || formatNames.length === 0) {
    throw new Error("ffprobe returned no container format");
  }

  const streams = payload.streams.map((stream, index) =>
    parseStream(stream, index),
  );
  const durationSeconds = readNonNegativeNumber(payload.format.duration);
  const bitrate = readNonNegativeInteger(payload.format.bit_rate);
  const formatName = readString(payload.format.format_long_name);

  return {
    provider: "ffmpeg",
    inputPath,
    formats: formatNames,
    ...(formatName ? { formatName } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(bitrate !== undefined ? { bitrate } : {}),
    sizeBytes,
    streams,
    durationMs,
  };
}

function parseStream(value: unknown, fallbackIndex: number): MediaStreamInfo {
  if (!isRecord(value)) {
    throw new Error("ffprobe returned an invalid stream");
  }

  const index = readNonNegativeInteger(value.index) ?? fallbackIndex;
  const type = normalizeStreamType(readString(value.codec_type));
  const codec = readString(value.codec_name) ?? "unknown";
  const profile = readString(value.profile);
  const durationSeconds = readNonNegativeNumber(value.duration);
  const bitrate = readNonNegativeInteger(value.bit_rate);
  const width = readPositiveInteger(value.width);
  const height = readPositiveInteger(value.height);
  const pixelFormat = readString(value.pix_fmt);
  const framesPerSecond = readFrameRate(value.avg_frame_rate);
  const sampleRate = readPositiveInteger(value.sample_rate);
  const channels = readPositiveInteger(value.channels);
  const channelLayout = readString(value.channel_layout);
  const language = isRecord(value.tags)
    ? readString(value.tags.language)
    : undefined;
  const attachedPicture =
    isRecord(value.disposition) && value.disposition.attached_pic === 1;

  return {
    index,
    type,
    codec,
    ...(profile ? { profile } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(bitrate !== undefined ? { bitrate } : {}),
    ...(language ? { language } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(pixelFormat ? { pixelFormat } : {}),
    ...(framesPerSecond !== undefined ? { framesPerSecond } : {}),
    ...(attachedPicture ? { attachedPicture: true } : {}),
    ...(sampleRate !== undefined ? { sampleRate } : {}),
    ...(channels !== undefined ? { channels } : {}),
    ...(channelLayout ? { channelLayout } : {}),
  };
}

export function validateRequiredStream(
  inspection: InspectMediaResult,
  format: MediaConvertFormat,
): void {
  if (format === "mp4" || format === "webm") {
    if (!hasVideo(inspection)) {
      throw new TypeError(`${format} conversion requires a video stream`);
    }
    return;
  }

  if (!inspection.streams.some((stream) => stream.type === "audio")) {
    throw new TypeError(`${format} conversion requires an audio stream`);
  }
}

export function hasVideo(inspection: InspectMediaResult): boolean {
  return inspection.streams.some(
    (stream) => stream.type === "video" && stream.attachedPicture !== true,
  );
}

export function requireVideoStream(
  inspection: InspectMediaResult,
  operation: string,
): MediaStreamInfo {
  const stream = inspection.streams.find(
    (candidate) =>
      candidate.type === "video" && candidate.attachedPicture !== true,
  );

  if (!stream) {
    throw new TypeError(`${operation} requires a video stream`);
  }

  return stream;
}

export function validateRemuxStreams(
  input: InspectMediaResult,
  output: InspectMediaResult,
): void {
  const inputStreams = input.streams.map(streamIdentity);
  const outputStreams = output.streams.map(streamIdentity);

  if (
    inputStreams.length !== outputStreams.length ||
    inputStreams.some((stream, index) => stream !== outputStreams[index])
  ) {
    throw new Error("FFmpeg remux did not preserve every input stream");
  }
}

function streamIdentity(stream: MediaStreamInfo): string {
  return `${stream.type}:${stream.codec}`;
}

function normalizeStreamType(
  value: string | undefined,
): MediaStreamInfo["type"] {
  switch (value) {
    case "video":
    case "audio":
    case "subtitle":
    case "data":
    case "attachment":
      return value;
    default:
      return "unknown";
  }
}

function readFrameRate(value: unknown): number | undefined {
  const text = readString(value);
  if (!text) {
    return undefined;
  }

  const [numeratorText, denominatorText] = text.split("/");
  const numerator = Number(numeratorText);
  const denominator = Number(denominatorText);

  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    numerator < 0 ||
    denominator <= 0
  ) {
    return undefined;
  }

  return numerator / denominator;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readNonNegativeNumber(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : Number(readString(value));
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function readNonNegativeInteger(value: unknown): number | undefined {
  const number = readNonNegativeNumber(value);
  return number !== undefined && Number.isSafeInteger(number)
    ? number
    : undefined;
}

function readPositiveInteger(value: unknown): number | undefined {
  const number = readNonNegativeInteger(value);
  return number !== undefined && number > 0 ? number : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
