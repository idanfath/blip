import { createAppConfig, type AppConfig } from "@src/config/index.ts";
import {
  Aria2cProvider,
  InstaloaderProvider,
  MediaDownloaderService,
  YtDlpProvider,
} from "@src/services/media-downloader/index.ts";
import {
  CurrentsProvider,
  GNewsProvider,
  NewsDataProvider,
  NewsService,
} from "@src/services/news/index.ts";
import {
  DiscordWebhookProvider,
  NotifierService,
  TelegramBotProvider,
} from "@src/services/notifier/index.ts";
import { QrService } from "@src/services/qr/index.ts";
import {
  SearchService,
  SerperProvider,
  TavilyProvider,
} from "@src/services/search/index.ts";
import {
  GroqSpeechToTextProvider,
  NineRouterSpeechToTextProvider,
  SpeechToTextService,
} from "@src/services/speech-to-text/index.ts";
import {
  OpenMeteoProvider,
  WeatherApiProvider,
  WeatherService,
} from "@src/services/weather/index.ts";

export function createBlip(config: AppConfig = createAppConfig()) {
  const aria2c = new Aria2cProvider(config.mediaDownloader.aria2c);
  const ytDlp = new YtDlpProvider(config.mediaDownloader.ytDlp);
  const instaloader = new InstaloaderProvider(
    config.mediaDownloader.instaloader,
  );
  const gnews = new GNewsProvider(config.news.gnews);
  const currents = new CurrentsProvider(config.news.currents);
  const newsdata = new NewsDataProvider(config.news.newsdata);
  const discord = new DiscordWebhookProvider(config.notifier.discord);
  const telegram = new TelegramBotProvider(config.notifier.telegram);
  const serper = new SerperProvider(config.search.serper);
  const tavily = new TavilyProvider(config.search.tavily);
  const groqSpeechToText = new GroqSpeechToTextProvider(
    config.speechToText.groq,
  );
  const nineRouterSpeechToText = new NineRouterSpeechToTextProvider(
    config.speechToText.nineRouter,
  );
  const openMeteo = new OpenMeteoProvider(config.weather.openMeteo);
  const weatherApi = new WeatherApiProvider(config.weather.weatherApi);

  return {
    mediaDownloader: new MediaDownloaderService(aria2c, ytDlp, instaloader),
    news: new NewsService(
      gnews,
      currents,
      newsdata,
      config.news.defaultProvider,
      undefined,
      config.news.defaultLanguage,
      config.news.defaultCountry,
    ),
    notifier: new NotifierService(discord, telegram),
    qr: new QrService(),
    search: new SearchService(
      serper,
      tavily,
      config.search.defaultProvider,
    ),
    speechToText: new SpeechToTextService(
      groqSpeechToText,
      nineRouterSpeechToText,
      config.speechToText.defaultProvider,
    ),
    weather: new WeatherService(
      openMeteo,
      weatherApi,
      config.weather.defaultProvider,
      config.weather.defaultLocation,
    ),
  };
}

export type Blip = ReturnType<typeof createBlip>;
