import { expect, test } from "bun:test";
import { createBlip, createAppConfig } from "@src/index.ts";
import { SearchService } from "@src/services/search/index.ts";
import { NewsService } from "@src/services/news/index.ts";
import { FetchService } from "@src/services/fetch/index.ts";
import { WeatherService } from "@src/services/weather/index.ts";

test("mixed service options cannot silently bypass a writer", () => {
  const blip = createBlip(createAppConfig({}));
  const { search, news, fetch, weather } = blip;
  const { serper, tavily, exa } = search;
  const { openMeteo, weatherApi } = weather;
  const writer = async () => {};
  const error = "cannot mix named and positional service options";
  for (const construct of [
    // @ts-expect-error mixed constructor forms must also fail type checking
    () => new SearchService(serper, tavily, exa, {}, writer),
    // @ts-expect-error named options cannot precede a positional writer
    () => new NewsService(news.gnews, news.currents, news.newsdata, {}, writer),
    // @ts-expect-error named options cannot precede a positional writer
    () => new FetchService(fetch.exa, fetch.tavily, {}, writer),
    // @ts-expect-error named options cannot precede a positional location
    () => new WeatherService(openMeteo, weatherApi, {}, "x", writer),
  ])
    expect(construct).toThrow(error);
  blip.close();
});
