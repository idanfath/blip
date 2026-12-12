import { extname, resolve } from "node:path";
import { mediaItemIsSelected } from "../item-selection.ts";
import type { MediaItemRange } from "../types.ts";

const mediaExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".mp4"]);

export function collectMediaPaths(
  names: readonly string[],
  outputDir: string,
  shortcode: string,
  itemSelection?: readonly MediaItemRange[],
): string[] {
  return names
    .map((name) => {
      const extension = extname(name).toLowerCase();
      if (!mediaExtensions.has(extension)) {
        return undefined;
      }

      const itemIndex = readMediaItemIndex(name, shortcode, extension);
      if (
        itemIndex === undefined ||
        (itemSelection && !mediaItemIsSelected(itemIndex, itemSelection))
      ) {
        return undefined;
      }

      return { itemIndex, name };
    })
    .filter(
      (item): item is { itemIndex: number; name: string } => item !== undefined,
    )
    .sort(
      (left, right) =>
        left.itemIndex - right.itemIndex || left.name.localeCompare(right.name),
    )
    .map(({ name }) => resolve(outputDir, name));
}

function readMediaItemIndex(
  name: string,
  shortcode: string,
  extension: string,
): number | undefined {
  const stem = name.slice(0, -extension.length);
  if (stem === shortcode) {
    return 1;
  }

  const prefix = `${shortcode}_`;
  if (!stem.startsWith(prefix)) {
    return undefined;
  }

  const index = Number(stem.slice(prefix.length));
  return Number.isSafeInteger(index) && index > 0 ? index : undefined;
}

export function selectMetadataFile(
  names: readonly string[],
  shortcode: string,
): string | undefined {
  const candidates = names
    .filter(
      (name) =>
        name.startsWith(shortcode) && name.toLowerCase().endsWith(".json"),
    )
    .sort();

  return (
    candidates.find((name) => name === `${shortcode}.json`) ?? candidates[0]
  );
}
