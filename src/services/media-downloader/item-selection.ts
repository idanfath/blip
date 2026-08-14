import type { MediaItemRange } from "./types.ts";

export function normalizeMediaItemSelection(
  selection: readonly MediaItemRange[],
): MediaItemRange[] {
  if (selection.length === 0) {
    throw new TypeError("media item selection must not be empty");
  }

  const ranges = selection.map((range) => {
    if (
      !range ||
      !Number.isSafeInteger(range.start) ||
      !Number.isSafeInteger(range.end) ||
      range.start < 1 ||
      range.end < 1
    ) {
      throw new TypeError("media item ranges must use positive integers");
    }
    if (range.start > range.end) {
      throw new TypeError("media item ranges must be ascending");
    }
    return { ...range };
  });

  ranges.sort(
    (left, right) => left.start - right.start || left.end - right.end,
  );
  const normalized: MediaItemRange[] = [];

  for (const range of ranges) {
    const previous = normalized.at(-1);
    if (previous && range.start <= previous.end + 1) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      normalized.push(range);
    }
  }

  return normalized;
}

export function assertMediaItemSelectionWithin(
  selection: readonly MediaItemRange[],
  itemCount: number,
): void {
  const last = selection.at(-1);
  if (last && last.end > itemCount) {
    throw new RangeError(
      `media item selection requests item ${last.end}, but only ${itemCount} ${itemCount === 1 ? "item is" : "items are"} available`,
    );
  }
}

export function resolveMediaItemSelection(
  itemCount: number,
  selection?: readonly MediaItemRange[],
  exclusion?: readonly MediaItemRange[],
): MediaItemRange[] {
  if (!Number.isSafeInteger(itemCount) || itemCount < 1) {
    throw new RangeError("media item count must be a positive integer");
  }

  const included = selection
    ? normalizeMediaItemSelection(selection)
    : [{ start: 1, end: itemCount }];
  assertMediaItemSelectionWithin(included, itemCount);

  if (!exclusion) {
    return included;
  }

  const excluded = normalizeMediaItemSelection(exclusion);
  assertMediaItemSelectionWithin(excluded, itemCount);
  const resolved: MediaItemRange[] = [];

  for (const range of included) {
    let start = range.start;

    for (const removed of excluded) {
      if (removed.end < start) {
        continue;
      }
      if (removed.start > range.end) {
        break;
      }
      if (removed.start > start) {
        resolved.push({ start, end: removed.start - 1 });
      }

      start = Math.max(start, removed.end + 1);
      if (start > range.end) {
        break;
      }
    }

    if (start <= range.end) {
      resolved.push({ start, end: range.end });
    }
  }

  if (resolved.length === 0) {
    throw new RangeError("media item selection excludes every selected item");
  }

  return resolved;
}

export function mediaItemIsSelected(
  index: number,
  selection: readonly MediaItemRange[],
): boolean {
  return selection.some((range) => index >= range.start && index <= range.end);
}
