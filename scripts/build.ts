import { createRequire } from "node:module";
import { basename, dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const sharpVersion = readSharpVersion();
const runtimePlatform = resolveSharpRuntimePlatform();
const addonPackageName = `@img/sharp-${runtimePlatform}`;
const addonPackagePath = require.resolve(`${addonPackageName}/package`);
const addonPackageRoot = dirname(addonPackagePath);
const addonPath = findSharpAddon(addonPackageRoot);
const libvipsPackageName = `@img/sharp-libvips-${runtimePlatform}`;
const libvipsPath = resolveOptionalPackageAsset(`${libvipsPackageName}/binary`);
const bindingModule = createSharpBindingModule({
  sharpVersion,
  runtimePlatform,
  addonPath,
  libvipsPath,
});

const result = await Bun.build({
  entrypoints: ["src/interfaces/cli/index.ts"],
  define: { BLIP_STANDALONE: "true" },
  compile: { outfile: "dist/blip" },
  plugins: [
    {
      name: "blip-sharp-native-binding",
      setup(build) {
        build.onLoad({ filter: /[\\/]sharp[\\/]dist[\\/]sharp\.mjs$/ }, () => ({
          contents: bindingModule,
          loader: "js",
        }));
      },
    },
  ],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }

  process.exit(1);
}

type SharpBindingModuleOptions = {
  sharpVersion: string;
  runtimePlatform: string;
  addonPath: string;
  libvipsPath?: string;
};

function readSharpVersion(): string {
  const sharpEntryPath = require.resolve("sharp");
  const packagePath = resolve(sharpEntryPath, "..", "..", "package.json");
  const packageJson = require(packagePath) as { version?: unknown };

  if (typeof packageJson.version !== "string" || !packageJson.version) {
    throw new Error("Sharp package version could not be determined");
  }

  return packageJson.version;
}

function resolveSharpRuntimePlatform(): string {
  const candidates =
    process.platform === "linux"
      ? [`linux-${process.arch}`, `linuxmusl-${process.arch}`]
      : [`${process.platform}-${process.arch}`];

  for (const candidate of candidates) {
    try {
      require.resolve(`@img/sharp-${candidate}/package`);
      return candidate;
    } catch {}
  }

  throw new Error(
    `Sharp native package is unavailable for ${process.platform}-${process.arch}`,
  );
}

function findSharpAddon(packageRoot: string): string {
  const glob = new Bun.Glob("lib/*.node");
  const matches = Array.from(
    glob.scanSync({ cwd: packageRoot, absolute: true }),
  );

  if (matches.length !== 1 || !matches[0]) {
    throw new Error("Sharp native addon could not be determined");
  }

  return matches[0];
}

function resolveOptionalPackageAsset(specifier: string): string | undefined {
  try {
    return require.resolve(specifier);
  } catch {
    return undefined;
  }
}

function createSharpBindingModule(options: SharpBindingModuleOptions): string {
  const addonName = basename(options.addonPath);
  const libvipsName = options.libvipsPath
    ? basename(options.libvipsPath)
    : undefined;
  const imports = [
    `import addonAsset from ${JSON.stringify(options.addonPath)} with { type: "file" };`,
    ...(options.libvipsPath
      ? [
          `import libvipsAsset from ${JSON.stringify(options.libvipsPath)} with { type: "file" };`,
        ]
      : []),
  ].join("\n");
  const materializeLibvips = options.libvipsPath
    ? `materialize(libvipsAsset, join(packageRoot, ${JSON.stringify(
        `sharp-libvips-${options.runtimePlatform}`,
      )}, "lib", ${JSON.stringify(libvipsName)}));`
    : "";

  return `${imports}
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { resolveXdgHome } from ${JSON.stringify(resolve("src/shared/files/xdg-home.ts"))};
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const cacheHome = resolveXdgHome(process.env, "XDG_CACHE_HOME");
const packageRoot = join(
  cacheHome,
  "blip",
  "sharp",
  ${JSON.stringify(options.sharpVersion)},
  ${JSON.stringify(options.runtimePlatform)},
  "node_modules",
  "@img",
);
const addonPath = join(
  packageRoot,
  ${JSON.stringify(`sharp-${options.runtimePlatform}`)},
  "lib",
  ${JSON.stringify(addonName)},
);

${materializeLibvips}
materialize(addonAsset, addonPath);

const sharp = createRequire(import.meta.url)(addonPath);
export default sharp;

function materialize(asset, targetPath) {
  if (existsSync(targetPath)) {
    return;
  }

  mkdirSync(dirname(targetPath), { recursive: true });
  const temporaryPath = \`\${targetPath}.\${process.pid}.tmp\`;

  try {
    writeFileSync(temporaryPath, readFileSync(asset));
    renameSync(temporaryPath, targetPath);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}
`;
}
