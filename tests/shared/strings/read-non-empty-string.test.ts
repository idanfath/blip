import { expect, test } from "bun:test";
import { readNonEmptyString } from "@src/shared/strings/read-non-empty-string.ts";

test("reads trimmed string fields and preserves internal whitespace", () => {
  const value = {
    title: "\u00a0Two  words\n\t",
    blank: " \n",
    count: 3,
  };

  expect(readNonEmptyString(value, "title")).toBe("Two  words");
  expect(readNonEmptyString(value, "blank")).toBeUndefined();
  expect(readNonEmptyString(value, "count")).toBeUndefined();
  expect(readNonEmptyString(value, "missing")).toBeUndefined();
  expect(readNonEmptyString(Object.create(value), "title")).toBe("Two  words");
});
