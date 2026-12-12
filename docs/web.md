# Web, news, weather, and translation

Behavior and limits for `blip search`, `fetch`, `crawl`, `map`, `news`,
`weather`, and `translate`. Run `blip help <command>` for options.

## Shared rules

- The provider is the explicit `--provider`, then the configured default, then
  the sole configured provider. Weather defaults to Open-Meteo.
- Provider failure never triggers retries, merging, or fallback.
- `--json` prints normalized JSON. Combine it with `--out` to write a file.
  Existing files are preserved unless `--force` is supplied.
- Translation supports only `--json`.

### Caching

Successful results are cached in Blip's SQLite database. Errors are not cached.
Each cache write removes up to 128 expired entries across all capabilities.
`--fresh` bypasses the cache read and stores the new result.

| Capability | Default TTL | Variable |
| --- | --- | --- |
| Search | 5 minutes | `BLIP_SEARCH_CACHE_TTL_MS` |
| Fetch, crawl, map | 1 hour | `BLIP_FETCH_CACHE_TTL_MS` |
| News | 5 minutes | `BLIP_NEWS_CACHE_TTL_MS` |
| Weather | 15 minutes | `BLIP_WEATHER_CACHE_TTL_MS` |

Translation is not cached.

## Search

| Provider | Credential | Snippet content |
| --- | --- | --- |
| Serper | `BLIP_SERPER_API_KEY` | Short Google result excerpts, sometimes with a date |
| Tavily | `BLIP_TAVILY_API_KEY` | Longer query-focused extracts with a relevance `score` |
| Exa | `BLIP_EXA_API_KEY` | Query-relevant highlights with an estimated publication date |

```bash
blip search "recent vector database benchmarks" --provider exa --category research-paper
```

`--type`, `--category`, and `--country` require `--provider exa`. `--country` is
a location bias, not a strict filter. Summaries, answers, deep search, and domain
and date filters are not supported.

## Fetch, crawl, and map

Exa and Tavily reuse their search credentials. Set `BLIP_FETCH_PROVIDER` when
both are configured.

- **Fetch** returns one page as Markdown. Tavily uses advanced extraction. Exa
  requests full text from a fresh live crawl.
- **Crawl** returns a root page plus discovered subpages. `--limit` counts
  subpages, not the root. `--target` is Exa-only.
- **Map** lists discovered URLs without fetching content. It is Tavily-only.

Tavily crawl and map stay at one link depth and exclude external domains.

`--max-characters` applies after retrieval, separately to each page. The cache
stores the full page, so different character limits reuse one provider call.

Markdown files need `.md` or `.markdown`. JSON files need `--json` and `.json`.

## News

| | GNews | Currents | NewsData |
| --- | --- | --- | --- |
| Credential | `BLIP_GNEWS_API_KEY` | `BLIP_CURRENTS_API_KEY` | `BLIP_NEWSDATA_API_KEY` |
| `--from`, `--to` | Yes | Yes | No |
| `--in`, `--sort` | Yes | No | No |
| Headline `--query` | Yes | No | Yes |
| Categories | All | No `world` or `nation` | All |

- Date-only values use UTC day boundaries: `--from` starts at
  `00:00:00.000Z` and `--to` ends at `23:59:59.999Z`.
- Currents maps `science` and `technology` to one combined category.
- NewsData search covers its latest-news window, not its archive.
- `BLIP_NEWS_LANGUAGE` and `BLIP_NEWS_COUNTRY` set defaults. Explicit options
  override them.

Blip removes repeated URLs and repeated copies with the same title, source, and
timestamp. The first-ranked copy stays. This can return fewer articles than
requested because Blip does not request a refill. Provider totals stay as
reported by the provider.

## Weather

Open-Meteo works without a credential through its non-commercial endpoint.
`BLIP_OPEN_METEO_API_KEY` switches to the customer endpoints. WeatherAPI needs
`BLIP_WEATHERAPI_API_KEY`.

```bash
blip weather forecast "Makassar, Indonesia" --days 7
blip weather hourly --latitude -5.14861 --longitude 119.43194 --hours 24
```

Set `BLIP_WEATHER_LOCATION` to omit the target. An explicit place or coordinate
always overrides it. Hourly forecasts cover 1 through 168 hours. Daily forecasts
cover 1 through 14 days.

Open-Meteo results keep Open-Meteo and GeoNames attribution.

## Translate

Translation uses Google Translate's undocumented web endpoint, up to 5000
characters per request. It needs no API key, but it is not the official Cloud
Translation API. Availability and limits may change without notice.
