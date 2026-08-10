import {
  imageAspectRatios,
  imageInputExtensions,
  maxImageInputs,
  vertexImageModels,
} from "@src/services/image/index.ts";
import {
  backgroundRemovalProviders,
  imageConvertFormats,
  imageResizeFits,
  rembgModels,
} from "@src/services/media-processor/index.ts";

import type { CliCommandSpec, CliOptionSpec } from "../help/types.ts";

const destinationOptions: readonly CliOptionSpec[] = [
  {
    flags: ["--out"],
    valueName: "path",
    description: "Write to an explicit output path",
  },
  {
    flags: ["--force"],
    description: "Overwrite an existing --out destination",
    notes: ["Requires --out"],
  },
  {
    flags: ["--replace"],
    description: "Replace the source image after a successful transform",
    notes: ["Cannot be combined with --out"],
  },
];

const generateHelp: CliCommandSpec = {
  name: "generate",
  summary: "Generate one PNG from text and optional reference images",
  usage: ["blip image generate <prompt> [options]"],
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
      description: "Overwrite an existing --out destination",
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
        'blip image generate "A small red cabin in a snowy forest" --aspect 16:9',
    },
    {
      command:
        'blip image generate "Place this product in a modern studio" --image product.png',
    },
  ],
};

const compressHelp: CliCommandSpec = {
  name: "compress",
  summary: "Re-encode an image with Sharp to reduce file size",
  usage: ["blip image compress <file> [options]"],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    {
      flags: ["--quality"],
      valueName: "1-100",
      description: "Set output quality",
      notes: ["PNG quality enables palette quantization"],
    },
    ...destinationOptions,
  ],
  examples: [
    { command: "blip image compress photo.jpg --quality 75" },
    { command: "blip image compress photo.webp --replace" },
  ],
};

const convertHelp: CliCommandSpec = {
  name: "convert",
  summary: "Convert an image with Sharp or libheif",
  usage: ["blip image convert <file> --to <format> [options]"],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    {
      flags: ["--to"],
      valueName: "format",
      description: "Select the output image format",
      choices: ["jpg", ...imageConvertFormats],
    },
    {
      flags: ["--quality"],
      valueName: "1-100",
      description: "Set output quality when supported by the target format",
    },
    ...destinationOptions,
  ],
  notes: [
    "Without --out, conversion uses the source basename with the target extension.",
    "With --replace, successful format conversion removes the original source file.",
    "HEIC support is limited to HEIC to JPEG/PNG and JPEG/PNG to HEIC.",
    "HEIC conversion requires external libheif decoder and encoder tools.",
  ],
  examples: [
    { command: "blip image convert photo.png --to webp" },
    { command: "blip image convert photo.heic --to png" },
    { command: "blip image convert photo.jpg --to heic" },
    {
      command: "blip image convert photo.png --to avif --quality 60 --replace",
    },
  ],
};

const resizeHelp: CliCommandSpec = {
  name: "resize",
  summary: "Resize an image with Sharp",
  usage: ["blip image resize <file> (--width <px> | --height <px>) [options]"],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    {
      flags: ["--width"],
      valueName: "pixels",
      description: "Set the output width",
    },
    {
      flags: ["--height"],
      valueName: "pixels",
      description: "Set the output height",
    },
    {
      flags: ["--fit"],
      valueName: "mode",
      description: "Choose how both target dimensions are fitted",
      choices: imageResizeFits,
      defaultValue: "cover",
    },
    ...destinationOptions,
  ],
  notes: ["Supplying one dimension preserves the input aspect ratio."],
  examples: [
    { command: "blip image resize photo.jpg --width 1280" },
    {
      command:
        "blip image resize photo.jpg --width 1280 --height 720 --fit contain",
    },
  ],
};

const cropHelp: CliCommandSpec = {
  name: "crop",
  summary: "Extract a rectangular region from an image",
  usage: [
    "blip image crop <file> --left <px> --top <px> --width <px> --height <px> [options]",
  ],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    { flags: ["--left"], valueName: "pixels", description: "Left crop offset" },
    { flags: ["--top"], valueName: "pixels", description: "Top crop offset" },
    { flags: ["--width"], valueName: "pixels", description: "Crop width" },
    { flags: ["--height"], valueName: "pixels", description: "Crop height" },
    ...destinationOptions,
  ],
  examples: [
    {
      command:
        "blip image crop photo.jpg --left 100 --top 50 --width 500 --height 500",
    },
  ],
};

const rotateHelp: CliCommandSpec = {
  name: "rotate",
  summary: "Rotate an image by an angle",
  usage: ["blip image rotate <file> --degrees <number> [options]"],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    {
      flags: ["--degrees"],
      valueName: "number",
      description:
        "Rotate clockwise by this many degrees; negatives are allowed",
    },
    ...destinationOptions,
  ],
  examples: [
    { command: "blip image rotate photo.jpg --degrees 90" },
    { command: "blip image rotate photo.jpg --degrees -45 --replace" },
  ],
};

const rmbgHelp: CliCommandSpec = {
  name: "rmbg",
  summary: "Remove an image background locally or through remove.bg",
  usage: ["blip image rmbg <file> [options]"],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    {
      flags: ["--provider"],
      valueName: "provider",
      description: "Select local rembg or the remove.bg API",
      choices: backgroundRemovalProviders,
    },
    {
      flags: ["--model"],
      valueName: "model",
      description: "Select a local rembg segmentation model",
      choices: rembgModels,
    },
    ...destinationOptions,
  ],
  notes: [
    "Output is always PNG so transparency can be preserved.",
    "Provider selection uses --provider, BLIP_BACKGROUND_REMOVAL_PROVIDER, or the sole usable provider.",
    "Provider failures never trigger fallback to another provider.",
    "removebg requires BLIP_REMOVEBG_API_KEY; --model applies only to rembg.",
    "Without --out, output uses <source>-rmbg.png.",
    "With --replace, non-PNG inputs become <source>.png after successful removal.",
    "rembg is an external executable and downloads local ONNX models on first use.",
  ],
  examples: [
    { command: "blip image rmbg portrait.jpg" },
    { command: "blip image rmbg portrait.jpg --provider removebg" },
    { command: "blip image rmbg anime.png --model isnet-anime --replace" },
  ],
};

const inspectHelp: CliCommandSpec = {
  name: "inspect",
  summary: "Read normalized image metadata with Sharp",
  usage: ["blip image inspect <file> [--json]"],
  arguments: [{ name: "file", description: "Source image path" }],
  options: [
    {
      flags: ["--json"],
      description: "Print normalized image metadata as JSON",
    },
  ],
  examples: [
    { command: "blip image inspect photo.jpg" },
    { command: "blip image inspect photo.webp --json" },
  ],
};

export const imageHelp: CliCommandSpec = {
  name: "image",
  summary: "Generate, transform, and inspect images",
  usage: ["blip image <operation> [options]"],
  runnable: false,
  subcommands: [
    generateHelp,
    compressHelp,
    convertHelp,
    resizeHelp,
    cropHelp,
    rotateHelp,
    rmbgHelp,
    inspectHelp,
  ],
};
