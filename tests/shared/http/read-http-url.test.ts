import { expect, test } from "bun:test";
import { validateFetchRequest } from "@src/services/fetch/validation.ts";
import { readArticleUrl } from "@src/services/news/providers/normalization.ts";
import { readHttpUrlWithoutCredentials } from "@src/shared/http/read-http-url.ts";

test("normalizes HTTP URLs and preserves each provider's URL rules", () => {
  const url = "HTTPS://EXAMPLE.COM:443";
  const withUserinfo = "https://user:pass@example.com/";

  expect(readHttpUrlWithoutCredentials(` ${url} \n`)).toBe(
    "https://example.com/",
  );
  expect(readHttpUrlWithoutCredentials(`\u00a0${url}\u00a0`)).toBeUndefined();
  expect(readArticleUrl(`\u00a0${url}\u00a0`)).toBe("https://example.com/");
  expect(readArticleUrl(withUserinfo)).toBe(withUserinfo);
  expect(readHttpUrlWithoutCredentials(withUserinfo)).toBeUndefined();

  for (const invalid of ["file:///tmp/page", "/relative", 3]) {
    expect(readHttpUrlWithoutCredentials(invalid)).toBeUndefined();
    expect(readArticleUrl(invalid)).toBeUndefined();
  }
});

test("fetch validation keeps distinct URL errors", () => {
  expect(() => validateFetchRequest({ url: " \t" })).toThrow(
    "fetch URL must not be empty",
  );
  expect(() => validateFetchRequest({ url: "/relative" })).toThrow(
    "fetch URL must be a valid HTTP or HTTPS URL",
  );
  expect(() =>
    validateFetchRequest({ url: "https://user:pass@example.com/" }),
  ).toThrow("fetch URL must be an HTTP or HTTPS URL without credentials");
});
