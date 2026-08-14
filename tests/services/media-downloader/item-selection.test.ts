import { describe, expect, test } from "bun:test";

import {
  normalizeMediaItemSelection,
  resolveMediaItemSelection,
} from "@src/services/media-downloader/item-selection.ts";

describe("media item selection", () => {
  test("normalizes includes before subtracting exclusions", () => {
    expect(
      resolveMediaItemSelection(
        8,
        [
          { start: 4, end: 8 },
          { start: 1, end: 5 },
        ],
        [
          { start: 5, end: 5 },
          { start: 3, end: 4 },
        ],
      ),
    ).toEqual([
      { start: 1, end: 2 },
      { start: 6, end: 8 },
    ]);
  });

  test("starts with every item when only exclusions are provided", () => {
    expect(
      resolveMediaItemSelection(5, undefined, [{ start: 2, end: 3 }]),
    ).toEqual([
      { start: 1, end: 1 },
      { start: 4, end: 5 },
    ]);
  });

  test("rejects out-of-range or empty resolved selections", () => {
    expect(() =>
      resolveMediaItemSelection(3, undefined, [{ start: 4, end: 4 }]),
    ).toThrow(
      "media item selection requests item 4, but only 3 items are available",
    );
    expect(() =>
      resolveMediaItemSelection(
        3,
        [{ start: 2, end: 3 }],
        [{ start: 1, end: 3 }],
      ),
    ).toThrow("media item selection excludes every selected item");
  });

  test("rejects malformed library selections", () => {
    expect(() => normalizeMediaItemSelection([{ start: 0, end: 1 }])).toThrow(
      "media item ranges must use positive integers",
    );
    expect(() => normalizeMediaItemSelection([{ start: 2, end: 1 }])).toThrow(
      "media item ranges must be ascending",
    );
  });
});
