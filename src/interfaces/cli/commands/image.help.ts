import {
  imageAspectRatios,
  imageInputExtensions,
  maxImageInputs,
  vertexImageModels,
} from "@src/services/image/index.ts";

import type { CliCommandSpec } from "../help/types.ts";

const generateImageHelp: CliCommandSpec = {
  name: "image",
  summary: "Generate one PNG from text and optional reference images",
  usage: ["blip generate image <prompt> [options]"],
  arguments: [
    {
      name: "prompt",
      description: "Text description of the image to generate",
    },
  ],
  options: [
    {
      flags: ["--model"],
      valueName: "model",
      description: "Select the Vertex Gemini image model",
      choices: vertexImageModels,
      defaultValue: "vertex/gemini-3.1-flash-image",
    },
    {
      flags: ["--aspect"],
      valueName: "ratio",
      description: "Select the output aspect ratio for text-only generation",
      choices: imageAspectRatios,
      notes: [
        "Omitted requests use the model default",
        "Cannot be combined with --image",
      ],
    },
    {
      flags: ["--image"],
      valueName: "path",
      description: "Add a reference image; repeat for multiple inputs",
      notes: [
        `May be repeated up to ${maxImageInputs} times`,
        `Supported extensions: ${imageInputExtensions.join(", ")}`,
        "Each image must not exceed 7 MB",
      ],
    },
    {
      flags: ["--out"],
      valueName: "path",
      description: "Write the generated PNG to an explicit path",
    },
    {
      flags: ["--force"],
      description: "Replace an existing output file",
      notes: ["Requires --out"],
    },
    {
      flags: ["--json"],
      description: "Print normalized generation metadata as JSON",
    },
  ],
  notes: [
    "Text-only requests use Bifrost's /v1/images/generations endpoint.",
    "Reference-image requests use Bifrost's multipart image endpoint internally.",
    "The verified gateway returns exactly one PNG per request.",
  ],
  examples: [
    {
      command:
        'blip generate image "A small red cabin in a snowy forest" --aspect 16:9',
    },
    {
      command:
        'blip generate image "Place this product in a modern studio" --image product.png',
    },
    {
      command:
        'blip generate image "Combine both references into one composition" --image subject.png --image setting.png --json',
    },
  ],
};

export const generateHelp: CliCommandSpec = {
  name: "generate",
  summary: "Generate media through configured AI providers",
  usage: ["blip generate <type> [options]"],
  runnable: false,
  subcommands: [generateImageHelp],
};
