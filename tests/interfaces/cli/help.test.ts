import { describe, expect, test } from "bun:test";

import { CliUsageError } from "@src/interfaces/cli/errors.ts";
import { renderHelp } from "@src/interfaces/cli/help/render.ts";
import {
  resolveCommandContext,
  resolveHelpRequest,
} from "@src/interfaces/cli/help/resolve.ts";
import { rootCommandSpec } from "@src/interfaces/cli/help/spec.ts";

describe("resolveHelpRequest", () => {
  test("resolves root, nested, and explicit topic help", () => {
    expect(resolveHelpRequest(rootCommandSpec, [])?.command.name).toBe("blip");
    expect(
      resolveHelpRequest(rootCommandSpec, ["news", "headlines", "--help"])
        ?.command.name,
    ).toBe("headlines");
    expect(
      resolveHelpRequest(rootCommandSpec, ["weather", "hourly", "--help"])
        ?.command.name,
    ).toBe("hourly");
    expect(
      resolveHelpRequest(rootCommandSpec, ["help", "download", "yt-dlp"])
        ?.command.name,
    ).toBe("yt-dlp");
    expect(
      resolveHelpRequest(rootCommandSpec, ["help", "download", "tikwm"])
        ?.command.name,
    ).toBe("tikwm");
    expect(
      resolveHelpRequest(rootCommandSpec, ["help", "script", "run"])?.command
        .name,
    ).toBe("run");
  });

  test("shows help for non-runnable command groups", () => {
    expect(resolveHelpRequest(rootCommandSpec, ["news"])?.command.name).toBe(
      "news",
    );
  });

  test("does not intercept normal runnable commands", () => {
    expect(
      resolveHelpRequest(rootCommandSpec, ["search", "latest Bun release"]),
    ).toBeUndefined();
  });

  test("rejects unknown explicit help topics", () => {
    expect(() =>
      resolveHelpRequest(rootCommandSpec, ["help", "news", "weather"]),
    ).toThrow(CliUsageError);
  });
});

describe("resolveCommandContext", () => {
  test("selects command-specific help for usage errors", () => {
    expect(
      resolveCommandContext(rootCommandSpec, [
        "news",
        "headlines",
        "--category",
        "weather",
      ]).command.name,
    ).toBe("headlines");
    expect(
      resolveCommandContext(rootCommandSpec, [
        "download",
        "https://example.com/file.zip",
        "--provider",
        "other",
      ]).command.name,
    ).toBe("download");
  });
});

function renderTopic(...topic: string[]): string {
  const resolved = resolveHelpRequest(rootCommandSpec, ["help", ...topic]);
  if (!resolved) throw new Error(`missing help for ${topic.join(" ")}`);
  return renderHelp(resolved.command);
}

describe("renderHelp", () => {
  test("renders headline category choices dynamically", () => {
    const output = renderTopic("news", "headlines");

    expect(output).toContain("blip news headlines [options]");
    for (const category of [
      "general",
      "world",
      "nation",
      "business",
      "technology",
      "entertainment",
      "sports",
      "science",
      "health",
    ]) {
      expect(output).toContain(category);
    }
    expect(output).toContain("-h, --help");
  });

  test("renders provider-specific metadata fields", () => {
    const output = renderTopic("download", "yt-dlp");

    expect(output).toContain("durationSeconds");
    expect(output).toContain("formats");
    expect(output).toContain("comments");
    expect(output).toContain("comments metadata field requires --comments");
  });

  test("renders automatic media item selection", () => {
    const output = renderTopic("download");

    expect(output).toContain("--items");
    expect(output).toContain("--exclude-items");
    expect(output).toContain("1,3-5");
    expect(output).toContain("Uses all items when --items is omitted");
    expect(output).toContain("Works with automatic provider selection");
  });

  test("renders TikWM media, music, and third-party behavior", () => {
    const output = renderTopic("download", "tikwm");

    expect(output).toContain("--quality <quality>");
    expect(output).toContain("hd, standard, watermarked");
    expect(output).toContain("--music");
    expect(output).toContain("--music-only");
    expect(output).toContain("Stories are detected automatically");
    expect(output).toContain("unofficial remote third-party service");
    expect(output).toContain("never fall back");
  });

  test("renders root commands and help guidance", () => {
    const output = renderHelp(rootCommandSpec);

    expect(output).toContain("Commands:");
    expect(output).toContain("audio");
    expect(output).toContain("crawl");
    expect(output).toContain("download");
    expect(output).toContain("fetch");
    expect(output).toContain("image");
    expect(output).toContain("map");
    expect(output).toContain("news");
    expect(output).toContain("office");
    expect(output).toContain("skill");
    expect(output).toContain("speak");
    expect(output).toContain("transcribe");
    expect(output).toContain("translate");
    expect(output).toContain("uninstall");
    expect(output).toContain("video");
    expect(output).toContain("weather");
    expect(output).toContain("blip help [command [topic]]");
  });

  test("renders office conversion controls", () => {
    const output = renderTopic("office", "convert");

    expect(output).toContain("blip office convert <file> --to pdf");
    expect(output).toContain("docx, pptx, xlsx");
    expect(output).toContain("LibreOffice");
    expect(output).toContain("--out <path>");
    expect(output).toContain("--force");
  });

  test("renders fetch, crawl, and map controls", () => {
    const fetchOutput = renderTopic("fetch");
    const crawlOutput = renderTopic("crawl");
    const mapOutput = renderTopic("map");

    expect(fetchOutput).toContain("--provider <provider>");
    expect(fetchOutput).toContain("exa, tavily");
    expect(fetchOutput).toContain("--max-characters <count>");
    expect(fetchOutput).toContain("--fresh");
    expect(fetchOutput).toContain("--json");
    expect(fetchOutput).toContain("--out <path>");
    expect(crawlOutput).toContain("--limit <count>");
    expect(crawlOutput).toContain("Default: 10");
    expect(crawlOutput).toContain("--target <terms>");
    expect(crawlOutput).toContain("Exa only");
    expect(crawlOutput).toContain("root page is returned");
    expect(mapOutput).toContain("Discover linked URLs");
    expect(mapOutput).toContain("tavily");
    expect(mapOutput).toContain("--fresh");
    expect(mapOutput).toContain("Default: 10");
  });

  test("renders Exa search controls", () => {
    const output = renderTopic("search");

    expect(output).toContain("serper, tavily, exa");
    expect(output).toContain("instant, fast, auto");
    expect(output).toContain("research-paper");
    expect(output).toContain("financial-report");
    expect(output).toContain("--country <code>");
    expect(output).toContain("--fresh");
    expect(output).toContain("location bias, not a strict filter");
  });

  test("renders weather cache controls", () => {
    const output = renderTopic("weather", "current");

    expect(output).toContain("--fresh");
    expect(output).toContain("--json");
  });

  test("renders separate audio and video command surfaces", () => {
    const videoGenerateOutput = renderTopic("video", "generate");
    const videoConvertOutput = renderTopic("video", "convert");
    const audioConvertOutput = renderTopic("audio", "convert");
    const audioTrimOutput = renderTopic("audio", "trim");
    const audioSplitOutput = renderTopic("audio", "split");
    const compressOutput = renderTopic("video", "compress");
    const trimOutput = renderTopic("video", "trim");
    const remuxOutput = renderTopic("video", "remux");
    const thumbnailOutput = renderTopic("video", "thumbnail");
    const resizeOutput = renderTopic("video", "resize");
    const cropOutput = renderTopic("video", "crop");
    const rotateOutput = renderTopic("video", "rotate");

    expect(videoGenerateOutput).toContain("blip video generate <prompt>");
    expect(videoGenerateOutput).toContain("vertex/veo-3.1");
    expect(videoGenerateOutput).toContain("vertex/veo-3.1-fast");
    expect(videoGenerateOutput).toContain("vertex/veo-3.1-lite");
    expect(videoGenerateOutput).toContain("4, 6, 8");
    expect(videoGenerateOutput).toContain("16:9, 9:16");
    expect(videoGenerateOutput).toContain("Default: vertex/veo-3.1-fast");
    expect(videoConvertOutput).toContain("mp4, webm");
    expect(videoConvertOutput).toContain("H.264/AAC");
    expect(videoConvertOutput).not.toContain("mp3");
    expect(audioConvertOutput).toContain("mp3, m4a, opus, flac, wav");
    expect(audioConvertOutput).toContain("audio or video input");
    expect(audioConvertOutput).toContain("--trim-silence");
    expect(videoConvertOutput).not.toContain("--trim-silence");
    expect(audioConvertOutput).not.toContain("mp4, webm");
    expect(audioTrimOutput).toContain("blip audio trim <file>");
    expect(audioTrimOutput).toContain("Audio trim requires an explicit --to");
    expect(audioSplitOutput).toContain("--duration <time>");
    expect(audioSplitOutput).toContain("fixed, silence-before");
    expect(audioSplitOutput).toContain("Existing directories");
    expect(audioSplitOutput).toContain("manifest.json is always written");
    expect(compressOutput).toContain("light, balanced, strong");
    expect(compressOutput).toContain("Default: balanced");
    expect(compressOutput).toContain("result is not smaller");
    expect(trimOutput).toContain("--start <time>");
    expect(trimOutput).toContain("--end <time>");
    expect(trimOutput).toContain("mp4, webm");
    expect(remuxOutput).toContain("mp4, mkv, webm");
    expect(remuxOutput).toContain("without quality loss");
    expect(thumbnailOutput).toContain("jpeg, png");
    expect(thumbnailOutput).toContain("Default: jpeg");
    expect(thumbnailOutput).not.toContain("--replace");
    expect(resizeOutput).toContain("--width <px>");
    expect(resizeOutput).toContain("bounding box");
    expect(resizeOutput).toContain("mp4, webm");
    expect(cropOutput).toContain("--left <px>");
    expect(cropOutput).toContain("positive even");
    expect(rotateOutput).toContain("--degrees <number>");
    expect(rotateOutput).toContain("uncovered pixels are black");
    expect(() =>
      resolveHelpRequest(rootCommandSpec, ["help", "media"]),
    ).toThrow(CliUsageError);
  });

  test("renders image generation and processing help", () => {
    const generationOutput = renderTopic("image", "generate");

    expect(generationOutput).toContain(
      "blip image generate <prompt> [options]",
    );
    expect(generationOutput).toContain("vertex/gemini-3-pro-image");
    expect(generationOutput).toContain("vertex/gemini-3.1-flash-image");
    expect(generationOutput).toContain("vertex/gemini-3.1-flash-lite-image");
    expect(generationOutput).toContain("--aspect <ratio>");
    expect(generationOutput).toContain("21:9");
    expect(generationOutput).toContain("--image <path>");

    const imageOutput = renderTopic("image");

    for (const operation of [
      "generate",
      "compress",
      "convert",
      "resize",
      "crop",
      "rotate",
      "rmbg",
      "inspect",
    ]) {
      expect(imageOutput).toContain(operation);
    }

    const resizeOutput = renderTopic("image", "resize");
    expect(resizeOutput).toContain("cover, contain, fill, inside, outside");
    expect(resizeOutput).toContain("--replace");
    expect(resizeOutput).toContain("--force");

    const convertOutput = renderTopic("image", "convert");
    expect(convertOutput).toContain("HEIC to JPEG/PNG and JPEG/PNG to HEIC");
    expect(convertOutput).toContain("photo.heic --to png");
    expect(convertOutput).not.toContain("--provider");

    const rmbgOutput = renderTopic("image", "rmbg");
    expect(rmbgOutput).toContain("blip image rmbg <file> [options]");
    expect(rmbgOutput).toContain("birefnet-general");
    expect(rmbgOutput).toContain("isnet-anime");
    expect(rmbgOutput).toContain("Output is always PNG");
  });

  test("renders uninstall ownership and preservation notes", () => {
    const output = renderTopic("uninstall");

    expect(output).toContain("blip uninstall");
    expect(output).toContain(
      "user-installed Blip binary, completions, and skills",
    );
    expect(output).toContain("Configuration, credentials, SQLite data");
  });

  test("renders agent skill installation controls", () => {
    const installOutput = renderTopic("skill", "install");
    const uninstallOutput = renderTopic("skill", "uninstall");

    expect(installOutput).toContain("blip skill install [options]");
    expect(installOutput).toContain("--target <target>");
    expect(installOutput).toContain("auto, agents");
    expect(installOutput).toContain("bundled skill teaches agents");
    expect(installOutput).toContain("installed Blip CLI");
    expect(uninstallOutput).toContain("blip skill uninstall [options]");
    expect(uninstallOutput).toContain("Modified skill files are preserved");
    expect(uninstallOutput).toContain("--force");
  });

  test("renders script registry commands and input behavior", () => {
    const addOutput = renderTopic("script", "add");
    const runOutput = renderTopic("script", "run");

    expect(addOutput).toContain("blip script add <file-or-directory>");
    expect(addOutput).toContain("--runtime <runtime>");
    expect(addOutput).toContain("bun, python3, bash");
    expect(addOutput).toContain("--move");
    expect(runOutput).toContain("blip script run <name> [arguments...]");
    expect(runOutput).toContain("Everything after name belongs to the script");
    expect(runOutput).toContain("stdin, stdout, stderr");
  });

  test("renders text-to-speech models, formats, and playback", () => {
    const output = renderTopic("speak");

    expect(output).toContain("blip speak <text> [options]");
    expect(output).toContain("aura-2-thalia-en");
    expect(output).toContain("flux-haley-en");
    expect(output).toContain("edge-tts/id-ID-GadisNeural");
    expect(output).toContain("google-tts/id");
    expect(output).toContain("inworld/<model-id>/<voice-id>");
    expect(output).toContain("deepgram, 9router");
    expect(output).toContain("mp3, wav, ogg, flac, aac");
    expect(output).toContain("--list-models");
    expect(output).toContain("--route <route>");
    expect(output).toContain("--language <name-or-code>");
    expect(output).toContain("--fresh");
    expect(output).toContain("--json");
    expect(output).toContain("--play");
    expect(output).toContain("--out <path>");
  });

  test("renders translation options and endpoint warning", () => {
    const output = renderTopic("translate");

    expect(output).toContain("blip translate <text> --to <language> [options]");
    expect(output).toContain("--from <language>");
    expect(output).toContain("--to <language>");
    expect(output).toContain("--json");
    expect(output).toContain("undocumented Google Translate web endpoint");
  });

  test("renders speech-to-text providers, models, and timestamp choices", () => {
    const output = renderTopic("transcribe");

    expect(output).toContain("blip transcribe <media-path> [options]");
    expect(output).toContain("groq");
    expect(output).toContain("whisper-large-v3-turbo");
    expect(output).toContain("whisper-large-v3");
    expect(output).toContain("groq/distil-whisper-large-v3-en");
    expect(output).toContain("dg/nova-3");
    expect(output).toContain("dg/whisper-large");
    expect(output).toContain("groq/<model> or");
    expect(output).toContain("dg/<model> are also accepted");
    expect(output).toContain("segment, word");
    expect(output).toContain("--timestamps <values>");
    expect(output).toContain("--trim-silence");
    expect(output).toContain("preserves silence between spoken sections");
    expect(output).toContain("processed audio timeline");
    expect(output).toContain("--out <path>");
    expect(output).toContain("--force");
    expect(output).toContain("--format <format>");
  });

  test("renders parse providers including PaddleOCR and its flags", () => {
    const output = renderTopic("parse");

    expect(output).toContain("llamaparse, markitdown, paddleocr");
    expect(output).toContain("--orientation-classify");
    expect(output).toContain("--unwarp");
    expect(output).toContain("--chart-recognition");
  });
});

test("renders news date and search-field options dynamically", () => {
  const output = renderTopic("news", "search");

  expect(output).toContain("--from <date>");
  expect(output).toContain("--to <date>");
  expect(output).toContain("--in <fields>");
  expect(output).toContain("--fresh");
  expect(output).toContain("--json");
  expect(output).toContain("title, description, content");
});
