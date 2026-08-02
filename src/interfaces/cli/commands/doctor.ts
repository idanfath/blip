import { createBlip } from "@src/bootstrap.ts";

export async function runDoctor(): Promise<number> {
  const diagnostic = await createBlip().mediaDownloader.aria2c.diagnose();

  console.log(`aria2c: ${diagnostic.ok ? "ok" : "failed"}`);
  console.log(`  configured: ${diagnostic.configuredBinary}`);

  if (diagnostic.resolvedPath) {
    console.log(`  path: ${diagnostic.resolvedPath}`);
  }

  if (diagnostic.version) {
    console.log(`  version: ${diagnostic.version}`);
  }

  if (diagnostic.error) {
    console.error(`  error: ${diagnostic.error}`);
  }

  if (!diagnostic.ok) {
    console.error("Install aria2 and ensure aria2c is available on PATH.");
    return 1;
  }

  return 0;
}
