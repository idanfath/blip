import { defaultMediaSplitOptions } from "../config.ts";
import {
  mediaAudioFormats,
  type InspectMediaResult,
  type MediaConvertFormat,
  type MediaSplitStrategy,
  type SplitMediaRequest,
} from "../types.ts";

export type TimeRange = {
  startSeconds: number;
  endSeconds: number;
};

const maxSplitParts = 1000;
const silenceEdgeToleranceSeconds = 0.05;
const silencePaddingSeconds = 0.05;

export function readAudioDuration(
  inspection: InspectMediaResult,
  operation = "silence trimming",
): number {
  const streamDuration = inspection.streams.find(
    (stream) => stream.type === "audio",
  )?.durationSeconds;
  const duration =
    streamDuration !== undefined && streamDuration > 0
      ? streamDuration
      : inspection.durationSeconds;

  if (duration === undefined || duration <= 0) {
    throw new Error(`${operation} requires media with a known duration`);
  }

  return duration;
}

export function parseSilenceIntervals(output: string): TimeRange[] {
  const intervals: TimeRange[] = [];
  const eventPattern =
    /silence_(start|end):\s*(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi;
  let currentStart: number | undefined;

  for (const match of output.matchAll(eventPattern)) {
    const value = Number(match[2]);

    if (!Number.isFinite(value)) {
      continue;
    }

    if (match[1]?.toLowerCase() === "start") {
      currentStart = value;
      continue;
    }

    if (currentStart !== undefined && value >= currentStart) {
      intervals.push({ startSeconds: currentStart, endSeconds: value });
      currentStart = undefined;
    }
  }

  return intervals;
}

export function findSilenceTrimRange(
  intervals: readonly TimeRange[],
  durationSeconds: number,
): TimeRange | undefined {
  const first = intervals[0];
  const last = intervals.at(-1);
  const leadingEnd =
    first && first.startSeconds <= silenceEdgeToleranceSeconds
      ? first.endSeconds
      : 0;
  const trailingStart =
    last && last.endSeconds >= durationSeconds - silenceEdgeToleranceSeconds
      ? last.startSeconds
      : durationSeconds;
  const startSeconds = Math.max(0, leadingEnd - silencePaddingSeconds);
  const endSeconds = Math.min(
    durationSeconds,
    trailingStart + silencePaddingSeconds,
  );

  if (endSeconds - startSeconds < 0.001) {
    throw new Error("media input contains no non-silent audio");
  }

  if (startSeconds === 0 && endSeconds === durationSeconds) {
    return undefined;
  }

  return { startSeconds, endSeconds };
}

export function validateSplitOptions(request: SplitMediaRequest) {
  const strategy = validateSplitStrategy(
    request.strategy ?? defaultMediaSplitOptions.strategy,
  );
  const targetDurationSeconds = validatePositiveDuration(
    request.targetDurationSeconds,
    "audio split duration",
  );
  const searchWindowSeconds = validatePositiveDuration(
    request.searchWindowSeconds ?? defaultMediaSplitOptions.searchWindowSeconds,
    "audio split search window",
  );
  const minimumSilenceSeconds = validatePositiveDuration(
    request.minimumSilenceSeconds ??
      defaultMediaSplitOptions.minimumSilenceSeconds,
    "audio split minimum silence",
  );
  const silenceThresholdDb = validateSilenceThreshold(
    request.silenceThresholdDb ?? defaultMediaSplitOptions.silenceThresholdDb,
  );
  return {
    strategy,
    targetDurationSeconds,
    searchWindowSeconds,
    minimumSilenceSeconds,
    silenceThresholdDb,
  };
}

function validateSplitStrategy(value: string): MediaSplitStrategy {
  if (value === "fixed" || value === "silence-before") {
    return value;
  }

  throw new TypeError("audio split strategy must be fixed or silence-before");
}

function validatePositiveDuration(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${label} must be a positive number of seconds`);
  }

  return value;
}

function validateSilenceThreshold(value: number): number {
  if (!Number.isFinite(value) || value < -100 || value >= 0) {
    throw new TypeError(
      "audio split silence threshold must be between -100 and 0 dB",
    );
  }

  return value;
}

export function buildSplitRanges(
  durationSeconds: number,
  {
    targetDurationSeconds,
    strategy,
    searchWindowSeconds,
    minimumSilenceSeconds,
  }: ReturnType<typeof validateSplitOptions>,
  silenceIntervals: readonly TimeRange[],
): TimeRange[] {
  const ranges: TimeRange[] = [];
  let startSeconds = 0;

  while (durationSeconds - startSeconds > targetDurationSeconds + 0.001) {
    if (ranges.length >= maxSplitParts - 1) {
      throw new TypeError(
        `audio split supports at most ${maxSplitParts} parts; increase duration`,
      );
    }

    const targetSeconds = startSeconds + targetDurationSeconds;
    let endSeconds = targetSeconds;

    if (strategy === "silence-before") {
      const earliestCandidate = Math.max(
        startSeconds + targetDurationSeconds / 2,
        targetSeconds - searchWindowSeconds,
      );
      const candidates = silenceIntervals
        .filter(
          (interval) =>
            interval.endSeconds - interval.startSeconds >=
              minimumSilenceSeconds &&
            interval.endSeconds >= earliestCandidate &&
            interval.startSeconds <= targetSeconds,
        )
        .map((interval) =>
          interval.startSeconds <= targetSeconds &&
          interval.endSeconds >= targetSeconds
            ? targetSeconds
            : Math.min(
                targetSeconds,
                Math.max(
                  earliestCandidate,
                  (interval.startSeconds + interval.endSeconds) / 2,
                ),
              ),
        )
        .filter(
          (candidate) =>
            candidate >= earliestCandidate && candidate > startSeconds + 0.001,
        );
      endSeconds =
        candidates.length > 0 ? Math.max(...candidates) : targetSeconds;
    }

    ranges.push({ startSeconds, endSeconds });
    startSeconds = endSeconds;
  }

  ranges.push({ startSeconds, endSeconds: durationSeconds });
  return ranges;
}

export function validateTrimRange(
  startSeconds: number,
  endSeconds: number,
): TimeRange {
  const start = validateTimestamp(startSeconds, "trim start");
  const end = validateTimestamp(endSeconds, "trim end");

  if (end - start < 0.001) {
    throw new TypeError("media trim end must be after start");
  }

  return { startSeconds: start, endSeconds: end };
}

export function validateTimestamp(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative number of seconds`);
  }

  return value;
}

export function validateTrimRangeWithinMedia(
  range: TimeRange,
  inspection: InspectMediaResult,
  format: MediaConvertFormat,
): void {
  const durationSeconds = (mediaAudioFormats as readonly string[]).includes(
    format,
  )
    ? readAudioDuration(inspection, "audio trimming")
    : inspection.durationSeconds;

  if (durationSeconds === undefined) {
    return;
  }

  if (range.startSeconds >= durationSeconds) {
    throw new TypeError("trim start must be before media duration");
  }

  if (range.endSeconds > durationSeconds + 0.05) {
    throw new TypeError("trim end must not exceed media duration");
  }
}

export function validateTimestampWithinMedia(
  timestampSeconds: number,
  inspection: InspectMediaResult,
  label: string,
): void {
  if (
    inspection.durationSeconds !== undefined &&
    timestampSeconds >= inspection.durationSeconds
  ) {
    throw new TypeError(`${label} must be before media duration`);
  }
}
